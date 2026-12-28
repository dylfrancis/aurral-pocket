package expo.modules.castdevices

import android.os.SystemClock
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.SocketTimeoutException
import java.net.URI

// M-SEARCH replies are unicast to our ephemeral port. Only accept descriptions
// hosted by the responding address.
internal fun discoverRenderers(host: String, requests: List<String>): List<String> {
  val locations = linkedSetOf<String>()
  DatagramSocket().use { socket ->
    val destination = InetAddress.getByName(host)
    for (request in requests) {
      val data = request.toByteArray()
      socket.send(DatagramPacket(data, data.size, destination, 1900))
    }
    val deadline = SystemClock.elapsedRealtime() + 4500
    val buffer = ByteArray(8192)
    while (locations.size < 32) {
      val remaining = deadline - SystemClock.elapsedRealtime()
      if (remaining <= 0) break
      socket.soTimeout = remaining.toInt()
      val packet = DatagramPacket(buffer, buffer.size)
      try {
        socket.receive(packet)
      } catch (_: SocketTimeoutException) {
        break
      }
      if (!destination.isMulticastAddress && packet.address != destination) continue
      val location = String(buffer, 0, packet.length).lineSequence()
        .firstOrNull { it.startsWith("location:", ignoreCase = true) }
        ?.substringAfter(':')?.trim() ?: continue
      if (runCatching { URI(location).host }.getOrNull() == packet.address.hostAddress) {
        locations.add(location)
      }
    }
  }
  return locations.toList()
}
