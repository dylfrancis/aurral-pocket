import XCTest
@testable import NitroPlayer

/// The app keeps the first bytes of songs: the engine reads them from the phone and the rest from the server, here a
/// stand-in that answers byte ranges as Aurral does.
final class TrackPlayerHeadLoaderTests: XCTestCase {
  private static let kept = "Fri, 18 Dec 2026 10:00:00 GMT"
  private static let keptMilliseconds = 1_797_588_000_000.0
  private static let later = "Sat, 19 Dec 2026 10:00:00 GMT"
  private static let song = Data((0..<4000).map { UInt8(truncatingIfNeeded: $0 / 7) })

  private var headFile: URL!
  private var loader: TrackPlayerHeadLoader!

  override func setUpWithError() throws {
    headFile = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).flac")
    try Self.song.prefix(1000).write(to: headFile)
    FakeServer.song = Self.song
    FakeServer.changedAt = Self.kept
    FakeServer.ranges = []
    let configuration = URLSessionConfiguration.ephemeral
    configuration.protocolClasses = [FakeServer.self]
    loader = TrackPlayerHeadLoader(configuration: configuration)
  }

  override func tearDown() {
    try? FileManager.default.removeItem(at: headFile)
  }

  private func head() -> TrackHead {
    TrackHead(
      path: headFile.path, bytes: 1000, totalBytes: Int64(Self.song.count), since: Self.keptMilliseconds)
  }

  private func read(_ head: TrackHead, from start: Int64 = 0) -> (data: Data, error: Error?) {
    var data = Data()
    var failure: Error?
    let finished = expectation(description: "the read ends")
    loader.queue.async {
      _ = self.loader.read(
        head: head, request: URLRequest(url: URL(string: "https://server.test/stream/a")!),
        from: start, to: Int64(Self.song.count),
        receive: { data.append($0) },
        finish: {
          failure = $0
          finished.fulfill()
        })
    }
    wait(for: [finished], timeout: 5)
    return (data, failure)
  }

  func testASongReadsFromItsHeadAndOnlyTheRestFromTheServer() {
    let (data, error) = read(head())

    XCTAssertNil(error)
    XCTAssertEqual(data, Self.song)
    XCTAssertEqual(FakeServer.ranges, ["bytes=1000-3999"])
  }

  func testASeekPastTheHeadAsksTheServerFromThere() {
    XCTAssertEqual(read(head(), from: 2500).data, Self.song.subdata(in: 2500..<4000))
    XCTAssertEqual(FakeServer.ranges, ["bytes=2500-3999"])
  }

  func testACopyTheServerMadeAgainCarriesTheSongOn() {
    FakeServer.changedAt = Self.later
    let head = head()

    XCTAssertEqual(read(head).data, Self.song)
    XCTAssertEqual(FakeServer.ranges, ["bytes=1000-3999", "bytes=0-999"], "its start is compared")

    FakeServer.ranges = []
    XCTAssertEqual(read(head).data, Self.song)
    XCTAssertEqual(FakeServer.ranges, ["bytes=1000-3999"], "but once")
  }

  func testAFileThatChangedIsNeverReadOnFromTheOldOnesHead() {
    FakeServer.song = Data(Self.song.reversed())
    FakeServer.changedAt = Self.later

    let (data, error) = read(head())

    XCTAssertTrue(error is StaleHeadError)
    XCTAssertEqual(data, Self.song.prefix(1000), "nothing of the new file is played on")
    XCTAssertFalse(FileManager.default.fileExists(atPath: headFile.path), "the app finds its head gone")
    let url = URL(string: "https://server.test/stream/a")!
    XCTAssertNil(loader.wrap(url, head: head(), headers: nil), "the song's next item streams")
  }
}

/// Answers each byte range from `song`, and lists the ranges asked for.
private final class FakeServer: URLProtocol {
  static var song = Data()
  static var changedAt = ""
  static var ranges: [String] = []

  override class func canInit(with request: URLRequest) -> Bool { true }
  override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
  override func stopLoading() {}

  override func startLoading() {
    let range = request.value(forHTTPHeaderField: "Range") ?? ""
    Self.ranges.append(range)
    let bounds = range.dropFirst("bytes=".count).split(separator: "-").compactMap { Int($0) }
    let response = HTTPURLResponse(
      url: request.url!, statusCode: 206, httpVersion: "HTTP/1.1",
      headerFields: [
        "Content-Range": "bytes \(bounds[0])-\(bounds[1])/\(Self.song.count)",
        "Last-Modified": Self.changedAt,
      ])!
    client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
    client?.urlProtocol(self, didLoad: Self.song.subdata(in: bounds[0]..<(bounds[1] + 1)))
    client?.urlProtocolDidFinishLoading(self)
  }
}
