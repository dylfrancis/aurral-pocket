//
//  CastSessionManager.swift
//  NitroPlayer
//
//  Owns the Google Cast session lifecycle and remote media client, and bridges
//  Cast events back into TrackPlayerCore. All GoogleCast usage is guarded by
//  `#if canImport(GoogleCast)` so the library still builds when the SDK is not
//  linked — in that case every method is an inert no-op and casting is disabled.
//
//  Threading: the SDK is main-thread-affine, so SDK calls hop to main and reads are served from lock-guarded caches.
//

import Foundation
import MediaPlayer
import UIKit

#if canImport(GoogleCast)
import GoogleCast
#endif

final class CastSessionManager: NSObject {
  weak var core: TrackPlayerCore?

  private var isConfigured = false
  private var progressTimer: Timer?

  // MARK: - Lock-guarded caches (written on main, read from playerQueue / JS thread)

  private let stateLock = NSLock()
  private var _lastCurrentTrackId: String?
  private var _loadedTracks: [TrackItem] = []
  private var _hasLoadedMedia = false
  private var _cachedPlaybackState: TrackPlayerState = .stopped
  private var _lastEmittedPlaybackState: TrackPlayerState?
  private var _lastKnownRemotePosition: Double = 0
  private var _lastKnownRemoteDuration: Double = 0
  private var cachedState: CastState = .noDevicesAvailable
  private var cachedDeviceName: String?
  private var _castUrls: [String: String] = [:]

  // MARK: - Receiver queue reconciliation (main thread only)

  /// Serializes every receiver queue mutation and owns the item-id map.
  private let reconciler = CastQueueReconciler()
  private var catalog: [String: TrackItem] = [:]
  private var watchdog: DispatchWorkItem?
  private static let requestTimeout: TimeInterval = 10
  // A play()/pause() sent while a load is unanswered reaches the receiver's previous media (or none) and
  // is lost; the new media starts with the load's autoplay flag. So the last one is kept and applied to the
  // load: as its autoplay if it hasn't been sent yet, otherwise re-sent once the load completes.
  private var playIntentDuringLoad: Bool?
  private var loadRequestId: Int?

  // MARK: - Suspended sessions (main thread only)

  // iOS freezes the app soon after it leaves the screen, and drops its connections. The SDK takes a session that
  // lost its connection that way for one that lost the network, and ends it for good while the receiver plays on.
  // One suspended in time it resumes when the app is back.
  private enum Suspension {
    case none
    /// Nothing reaches the receiver, which plays on by itself.
    case waiting
    /// Playback went back to the phone meanwhile. `ends` when the listener asked for that.
    case left(ends: Bool)
  }
  private var suspension = Suspension.none
  /// What the listener asked for while nothing reached the receiver, for when it answers again.
  private var heldCommands: [() -> Void] = []
  /// The last of play and pause among them.
  private var heldPlay: Bool?
  /// A pause the receiver never got, for when it's followed again.
  private var pausesOnReturn = false
  /// The queue changed while nothing reached the receiver.
  private var needsSync = false
  private var awaitsFirstStatus = false
  private var suspendWork: DispatchWorkItem?
  private var leaveWork: DispatchWorkItem?
  private var backgroundTask = UIBackgroundTaskIdentifier.invalid
  /// Long enough for a session just started to load its queue, and well within the 30 s iOS gives.
  private static let backgroundStay: TimeInterval = 15
  /// A session that can't resume, away from its network, must not keep the controls.
  private static let resumeWait: TimeInterval = 5

  // MARK: - Sleep timer (main thread only, see CastSleepPlan)

  private var sleepStop: SleepStop?
  /// Where the receiver was told to pause.
  private var sleepMark: CastSleepMark?
  /// Items the receiver still pauses on, though the timer no longer stops there. The playing one waits until it's over.
  private var staleSleepMarks: Set<CastItemID> = []
  /// The time came while nothing was known of the receiver.
  private var isSleepDue = false
  /// The song being skipped, until the receiver moves on: marking its next one again would pause the skip.
  private var sleepSkipsFrom: CastItemID?
  private var isInBackground = false
  private var requestedRepeatMode = RepeatMode.off
  private var holdsRepeatOff = false

  private var isSuspended: Bool {
    if case .none = suspension { return false }
    return true
  }

  /// Track ID playing on the receiver (or expected to, right after a locally-initiated jump).
  var currentRemoteTrackId: String? {
    stateLock.lock(); defer { stateLock.unlock() }
    return _lastCurrentTrackId
  }

  /// The receiver's current track, resolved from what we last sent it.
  var currentRemoteTrackItem: TrackItem? {
    stateLock.lock(); defer { stateLock.unlock() }
    return _lastCurrentTrackId.flatMap { id in _loadedTracks.first { $0.id == id } }
  }

  /// IDs of the tracks last sent to the receiver, in queue order.
  var loadedTrackIds: [String] {
    stateLock.lock(); defer { stateLock.unlock() }
    return _loadedTracks.map { $0.id }
  }

  /// Whether the receiver currently has media loaded.
  var hasLoadedMedia: Bool {
    stateLock.lock(); defer { stateLock.unlock() }
    return _hasLoadedMedia
  }

  /// Last position reported by the receiver, used to resume locally on disconnect.
  var lastKnownRemotePosition: Double {
    stateLock.lock(); defer { stateLock.unlock() }
    return _lastKnownRemotePosition
  }

  /// Last duration reported by the receiver for the current item.
  var lastKnownRemoteDuration: Double {
    stateLock.lock(); defer { stateLock.unlock() }
    return _lastKnownRemoteDuration
  }

  /// Last playback state reported by the receiver.
  var cachedPlaybackState: TrackPlayerState {
    stateLock.lock(); defer { stateLock.unlock() }
    return _cachedPlaybackState
  }

  /// Pre-set the expected current track after a local jump so the receiver's status echo doesn't duplicate the track-change event.
  func setExpectedCurrentTrack(_ trackId: String?) {
    stateLock.lock(); defer { stateLock.unlock() }
    _lastCurrentTrackId = trackId
  }

  /// The app-supplied URL the receiver loads for `trackId`, if any (see `Cast.setCastUrls`).
  func castUrl(for trackId: String) -> String? {
    withState { _castUrls[trackId] }
  }

  func setCastUrls(_ urls: [String: String]) {
    withState { _castUrls.merge(urls) { _, new in new } }
  }

  func clearCastUrls() {
    withState { _castUrls.removeAll() }
  }

  private func withState<T>(_ body: () -> T) -> T {
    stateLock.lock(); defer { stateLock.unlock() }
    return body()
  }

  // MARK: - Configuration

  func configure(receiverApplicationId: String?) {
    #if canImport(GoogleCast)
    onMain { [weak self] in
      guard let self, !self.isConfigured else { return }
      self.isConfigured = true

      let appId = receiverApplicationId ?? kGCKDefaultMediaReceiverApplicationID
      let criteria = GCKDiscoveryCriteria(applicationID: appId)
      let options = GCKCastOptions(discoveryCriteria: criteria)
      // Suspended here instead, a little later: see appDidEnterBackground
      options.suspendSessionsWhenBackgrounded = false
      // Off by default: the Cast dialog's Stop Casting button would then end the session but
      // leave the receiver app playing.
      options.stopReceiverApplicationWhenEndingSession = true
      // We expose a custom Cast button (not GCKUICastButton), so device discovery
      // must begin immediately instead of waiting for a tap on a GCKUICastButton —
      // otherwise no devices are ever found.
      options.startDiscoveryAfterFirstTapOnCastButton = false
      options.physicalVolumeButtonsWillControlDeviceVolume = true
      options.disableAnalyticsLogging = true
      GCKCastContext.setSharedInstanceWith(options)

      let context = GCKCastContext.sharedInstance()
      // Begin scanning right away so devices are available before the picker opens.
      context.discoveryManager.startDiscovery()
      context.sessionManager.add(self)
      NotificationCenter.default.addObserver(
        self,
        selector: #selector(self.castStateDidChange),
        name: NSNotification.Name.gckCastStateDidChange,
        object: nil
      )
      NotificationCenter.default.addObserver(
        self, selector: #selector(self.appDidEnterBackground),
        name: UIApplication.didEnterBackgroundNotification, object: nil)
      NotificationCenter.default.addObserver(
        self, selector: #selector(self.appWillEnterForeground),
        name: UIApplication.willEnterForegroundNotification, object: nil)
      self.emitCastState()
    }
    #endif
  }

  // MARK: - State

  var isCasting: Bool {
    #if canImport(GoogleCast)
    return currentCastState() == .connected
    #else
    return false
    #endif
  }

  /// Cached — safe to call from the JS thread.
  func currentCastState() -> CastState {
    stateLock.lock(); defer { stateLock.unlock() }
    return cachedState
  }

  /// Cached — safe to call from the JS thread.
  func deviceName() -> String? {
    stateLock.lock(); defer { stateLock.unlock() }
    return cachedDeviceName
  }

  // MARK: - UI / session control

  func showCastPicker() {
    #if canImport(GoogleCast)
    DispatchQueue.main.async {
      guard self.isConfigured else { return }
      GCKCastContext.sharedInstance().presentCastDialog()
    }
    #endif
  }

  func endSession() {
    #if canImport(GoogleCast)
    DispatchQueue.main.async {
      guard self.isConfigured else { return }
      if self.isSuspended { return self.leaveSuspendedSession(ending: true) }
      GCKCastContext.sharedInstance().sessionManager.endSessionAndStopCasting(true)
    }
    #endif
  }

  // MARK: - Transport (all dispatched to main — GoogleCast is main-thread only)

  func play() {
    #if canImport(GoogleCast)
    onMain {
      self.heldPlay = self.isSuspended ? true : nil
      // From the lock screen, a car or Siri, and the session resumes only once the app is open
      if self.isSuspended, UIApplication.shared.applicationState == .background {
        return self.leaveSuspendedSession(ending: false)
      }
      self.whenReachable {
        if self.reconciler.hasUnfinishedLoad { self.playIntentDuringLoad = true }
        self.remoteClient?.play()
      }
    }
    #endif
  }

  func pause() {
    #if canImport(GoogleCast)
    onMain {
      self.heldPlay = self.isSuspended && UIApplication.shared.applicationState != .background ? false : nil
      self.whenReachable {
        if self.reconciler.hasUnfinishedLoad { self.playIntentDuringLoad = false }
        self.remoteClient?.pause()
      }
    }
    #endif
  }

  func seek(to position: Double) {
    #if canImport(GoogleCast)
    let trackId = currentRemoteTrackId
    onMain {
      self.whenReachable {
        // The receiver may have moved on while nothing reached it
        guard self.currentRemoteTrackId == trackId else { return }
        let options = GCKMediaSeekOptions()
        options.interval = position
        self.remoteClient?.seek(with: options)
      }
    }
    #endif
  }

  func skipToNext() {
    #if canImport(GoogleCast)
    onMain {
      self.whenReachable {
        self.unmarkForSkip()
        self.remoteClient?.queueNextItem()
      }
    }
    #endif
  }

  func setVolume(_ volume0to1: Float) {
    #if canImport(GoogleCast)
    onMain { self.remoteClient?.setStreamVolume(volume0to1) }
    #endif
  }

  func setPlaybackRate(_ rate: Float) {
    #if canImport(GoogleCast)
    onMain { self.whenReachable { self.remoteClient?.setPlaybackRate(rate) } }
    #endif
  }

  func setQueueRepeatMode(_ mode: RepeatMode) {
    #if canImport(GoogleCast)
    onMain {
      self.requestedRepeatMode = mode
      self.whenReachable {
        self.sendRepeatMode()
        self.syncSleepMark()
      }
    }
    #endif
  }

  // MARK: - Sleep timer

  func setSleepStop(_ stop: SleepStop?) {
    #if canImport(GoogleCast)
    onMain {
      self.sleepStop = stop
      self.isSleepDue = false
      self.syncSleepMark()
    }
    #endif
  }

  /// A timed stop came due. The song playing finishes first, as it would have with the app suspended.
  func sleepDeadlinePassed() {
    #if canImport(GoogleCast)
    onMain {
      guard case .at? = self.sleepStop else { return }
      self.isSleepDue = true
      if !self.isSuspended, !self.awaitsFirstStatus { self.settleDueSleep(resumed: false) }
    }
    #endif
  }

  /// Stop and unload the receiver (used when jumping to a track whose URL hasn't resolved yet).
  func stop() {
    #if canImport(GoogleCast)
    // No-op when nothing is loaded — avoids a pointless receiver RPC per updateTracks re-entry.
    let hadMedia: Bool = withState {
      let had = _hasLoadedMedia || !_loadedTracks.isEmpty
      _hasLoadedMedia = false
      _loadedTracks = []
      return had
    }
    guard hadMedia else { return }
    onMain { self.run(self.reconciler.unloadRequested()) }
    #endif
  }

  // MARK: - Queue loading / reconciliation

  /// Serialized with every other receiver mutation. `startIndex` is the item that should play.
  func loadQueue(
    tracks: [TrackItem], startIndex: Int, position: Double, autoplay: Bool, repeatMode: RepeatMode
  ) {
    #if canImport(GoogleCast)
    guard !tracks.isEmpty, startIndex >= 0, startIndex < tracks.count else { return }
    withState {
      _loadedTracks = tracks
      _hasLoadedMedia = true // optimistic; corrected by the next media status
      _lastCurrentTrackId = tracks[startIndex].id
      _lastKnownRemotePosition = position
    }
    onMain {
      for track in tracks { self.catalog[track.id] = track }
      let load = CastQueueLoad(
        tracks: tracks, startIndex: startIndex, position: position, autoplay: autoplay,
        repeatMode: repeatMode)
      if self.isSuspended, UIApplication.shared.applicationState != .background { self.leaveUnlessResumed() }
      self.run(self.reconciler.loadRequested(load))
    }
    #endif
  }

  /// Current-preserving operations, no reload.
  func reconcileQueue(desired tracks: [TrackItem], currentTrackId: String) {
    #if canImport(GoogleCast)
    onMain {
      for track in tracks { self.catalog[track.id] = track }
      if self.isSuspended {
        // Planned again by then, around the song the receiver has moved on to
        self.needsSync = true
        return
      }
      self.run(self.reconciler.desired(ids: tracks.map(\.id), currentId: currentTrackId))
    }
    #endif
  }

  /// Take over the queue an earlier run of the app left playing, without reloading it.
  func adoptReceiverQueue(tracks: [TrackItem], currentId: String) {
    #if canImport(GoogleCast)
    withState {
      _loadedTracks = tracks
      _hasLoadedMedia = true
      _lastCurrentTrackId = currentId
    }
    onMain {
      for track in tracks { self.catalog[track.id] = track }
      self.reconciler.beginAdoption()
      guard let client = self.remoteClient else { return }
      self.remoteMediaClient(client, didUpdate: client.mediaStatus)
    }
    #endif
  }

  // MARK: - Private helpers

  private func onMain(_ block: @escaping () -> Void) {
    if Thread.isMainThread { block() } else { DispatchQueue.main.async(execute: block) }
  }

  #if canImport(GoogleCast)
  /// Runs a command now, or once the receiver of a suspended session answers again.
  private func whenReachable(_ command: @escaping () -> Void) {
    if isSuspended {
      // A pause from the lock screen mustn't stop the receiver whenever the app is next opened
      guard UIApplication.shared.applicationState != .background else { return }
      leaveUnlessResumed()
    } else if !awaitsFirstStatus {
      return command()
    }
    heldCommands.append(command)
  }

  private var remoteClient: GCKRemoteMediaClient? {
    guard isConfigured else { return nil }
    return GCKCastContext.sharedInstance().sessionManager.currentCastSession?.remoteMediaClient
  }

  private func makeQueueItem(for track: TrackItem) -> GCKMediaQueueItem? {
    // The receiver fetches media itself — only remote URLs are playable (callers pre-filter with isTrackCastable).
    // When the app supplies Cast URLs, a track without one is not loadable (never fall back to the phone's URL)
    let urlString = castUrl(for: track.id) ?? ((core?.suppliesCastUrls ?? false) ? "" : track.url)
    guard !urlString.isEmpty, let contentURL = URL(string: urlString) else { return nil }

    let metadata = GCKMediaMetadata(metadataType: .musicTrack)
    metadata.setString(track.title, forKey: kGCKMetadataKeyTitle)
    metadata.setString(track.artist, forKey: kGCKMetadataKeyArtist)
    metadata.setString(track.album, forKey: kGCKMetadataKeyAlbumTitle)
    if let artwork = track.artwork, case let .second(art) = artwork, let artURL = URL(string: art) {
      metadata.addImage(GCKImage(url: artURL, width: 0, height: 0))
    }

    let infoBuilder = GCKMediaInformationBuilder(contentURL: contentURL)
    infoBuilder.streamType = .buffered
    infoBuilder.contentType = inferMimeType(urlString)
    infoBuilder.metadata = metadata
    infoBuilder.customData = ["trackId": track.id]
    // A conversion has no length the receiver can read
    if track.duration > 0 { infoBuilder.streamDuration = track.duration }

    let itemBuilder = GCKMediaQueueItemBuilder()
    itemBuilder.mediaInformation = infoBuilder.build()
    // The receiver pauses on reaching an item that doesn't autoplay
    itemBuilder.autoplay = true
    itemBuilder.preloadTime = 5
    return itemBuilder.build()
  }

  private func inferMimeType(_ url: String) -> String {
    // Pocket names the type after the URL, since Aurral's stream paths have no extension
    if let named = url.range(of: "#type=") { return String(url[named.upperBound...]) }
    let path = url.components(separatedBy: "?").first?.lowercased() ?? url.lowercased()
    if path.hasSuffix(".m3u8") { return "application/x-mpegurl" }
    if path.hasSuffix(".mpd") { return "application/dash+xml" }
    if path.hasSuffix(".flac") { return "audio/flac" }
    if path.hasSuffix(".wav") { return "audio/wav" }
    if path.hasSuffix(".opus") { return "audio/opus" }
    if path.hasSuffix(".ogg") { return "audio/ogg" }
    if path.hasSuffix(".aac") { return "audio/aac" }
    if path.hasSuffix(".m4a") || path.hasSuffix(".mp4") { return "audio/mp4" }
    return "audio/mpeg"
  }

  private func startProgressTimer() {
    onMain {
      self.progressTimer?.invalidate()
      self.progressTimer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
        self?.tickProgress()
      }
    }
  }

  private func stopProgressTimer() {
    onMain {
      self.progressTimer?.invalidate()
      self.progressTimer = nil
    }
  }

  private func tickProgress() {
    guard let client = remoteClient, hasPosition(client.mediaStatus) else { return }
    let position = client.approximateStreamPosition()
    let duration = client.mediaStatus?.mediaInformation?.streamDuration ?? 0
    let safeDuration = (duration.isFinite && duration > 0) ? duration : 0
    withState {
      if position.isFinite { _lastKnownRemotePosition = position }
      _lastKnownRemoteDuration = safeDuration
    }
    core?.emitCastProgress(position.isFinite ? position : 0, safeDuration)
    updateNowPlaying(position: position, duration: safeDuration)
  }

  /// An idle or loading receiver reads as 0, which isn't where playback is.
  private func hasPosition(_ status: GCKMediaStatus?) -> Bool {
    guard let state = status?.playerState else { return false }
    return state == .playing || state == .paused || state == .buffering
  }

  private func currentRemoteTrackId(_ status: GCKMediaStatus?) -> String? {
    guard let status else { return nil }
    let item = status.queueItem(withItemID: status.currentItemID)
    let info = item?.mediaInformation ?? status.mediaInformation
    return (info?.customData as? [String: Any])?["trackId"] as? String
  }

  /// Resolve the track currently playing on the receiver from its custom data.
  private func currentRemoteTrack(_ status: GCKMediaStatus?) -> TrackItem? {
    guard let trackId = currentRemoteTrackId(status) else { return nil }
    return withState { _loadedTracks.first { $0.id == trackId } }
  }

  private func mapPlayerState(_ state: GCKMediaPlayerState) -> TrackPlayerState {
    switch state {
    case .playing: return .playing
    case .paused: return .paused
    case .buffering, .loading: return .buffering
    case .idle: return .stopped
    default: return .paused
    }
  }

  private func updateNowPlaying(position: Double, duration: Double) {
    let track = withState { _lastCurrentTrackId.flatMap { id in _loadedTracks.first { $0.id == id } } }
    guard let track else { return }
    var info = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]
    info[MPMediaItemPropertyTitle] = track.title
    info[MPMediaItemPropertyArtist] = track.artist
    info[MPMediaItemPropertyAlbumTitle] = track.album
    if duration > 0 { info[MPMediaItemPropertyPlaybackDuration] = duration }
    if position.isFinite { info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = position }
    info[MPNowPlayingInfoPropertyPlaybackRate] = (remoteClient?.mediaStatus?.playerState == .playing) ? 1.0 : 0.0
    MPNowPlayingInfoCenter.default().nowPlayingInfo = info
  }
  #endif

  @objc private func castStateDidChange() {
    emitCastState()
  }

  /// The core moves playback on its own queue; reported sooner, the app could still read the old side.
  private func emitCastStateAfterMove() {
    core?.playerQueue.async { [weak self] in
      DispatchQueue.main.async { self?.emitCastState() }
    }
  }

  /// Refreshes the cache from live Cast state and notifies listeners. Callers must be on the main thread.
  private func emitCastState() {
    refreshCacheOnMain()
    core?.notifyCastStateChangeListeners(currentCastState(), deviceName())
  }

  /// Re-read live Cast state into the cache. MUST be called on the main thread.
  private func refreshCacheOnMain() {
    #if canImport(GoogleCast)
    guard isConfigured else {
      withState {
        cachedState = .noDevicesAvailable
        cachedDeviceName = nil
      }
      return
    }
    let newState: CastState
    switch GCKCastContext.sharedInstance().castState {
    case .noDevicesAvailable: newState = .noDevicesAvailable
    case .notConnected: newState = .notConnected
    case .connecting: newState = .connecting
    case .connected: newState = .connected
    @unknown default: newState = .notConnected
    }
    let name = GCKCastContext.sharedInstance().sessionManager.currentCastSession?.device.friendlyName
    withState {
      cachedState = newState
      cachedDeviceName = name
    }
    #endif
  }
}

#if canImport(GoogleCast)
// MARK: - Reconciler host (main thread)

extension CastSessionManager {

  /// Every receiver mutation goes through here.
  fileprivate func run(_ effect: CastQueueEffect) {
    switch effect {
    case .none:
      publishOrder()
    case .send(let op):
      send(op)
    case .sendLoad(let load):
      sendLoad(load)
    case .sendUnload:
      guard let client = remoteClient else { return recover("no client") }
      track(client.stop())
    case .recover(let reason):
      recover(reason)
    }
  }

  private func send(_ op: CastQueueOp) {
    guard let client = remoteClient else { return recover("no client") }
    let ids = reconciler.order
    let trackOf = reconciler.trackOf
    func itemIDs(_ trackIds: [String]) -> [NSNumber]? {
      var out: [NSNumber] = []
      for trackId in trackIds {
        guard let id = ids.first(where: { trackOf[$0] == trackId }) else { return nil }
        out.append(NSNumber(value: id))
      }
      return out
    }
    switch op {
    case .remove(let trackIds):
      guard let items = itemIDs(trackIds) else { return recover("unknown item for remove") }
      track(client.queueRemoveItems(withIDs: items))
    case .insert(let trackIds):
      let tracks = trackIds.compactMap { catalog[$0] }
      guard tracks.count == trackIds.count else { return recover("catalog miss") }
      let items = tracks.compactMap { makeQueueItem(for: $0) }
      guard items.count == tracks.count else { return recover("uncastable item") }
      track(client.queueInsert(items, beforeItemWithID: kGCKMediaQueueInvalidItemID))
    case .moveToEnd(let trackIds):
      guard let items = itemIDs(trackIds) else { return recover("unknown item for reorder") }
      track(
        client.queueReorderItems(
          withIDs: items, insertBeforeItemWithID: kGCKMediaQueueInvalidItemID))
    case .moveBefore(let trackIds, let anchor):
      guard let items = itemIDs(trackIds),
        let anchorId = ids.first(where: { trackOf[$0] == anchor })
      else { return recover("unknown item for reorder") }
      track(client.queueReorderItems(withIDs: items, insertBeforeItemWithID: anchorId))
    }
  }

  private func sendLoad(_ load: CastQueueLoad) {
    guard let client = remoteClient else { return recover("no client") }
    // New items, none of them marked
    forgetSleepMarks()
    requestedRepeatMode = load.repeatMode
    let autoplay = playIntentDuringLoad ?? load.autoplay
    playIntentDuringLoad = nil
    let items = load.tracks.compactMap { makeQueueItem(for: $0) }
    guard items.count == load.tracks.count else { return recover("uncastable item") }
    let queueData = GCKMediaQueueDataBuilder(queueType: .generic)
    queueData.items = items
    queueData.startIndex = UInt(load.startIndex)
    switch load.repeatMode {
    case .track: queueData.repeatMode = .single
    case .playlist: queueData.repeatMode = .all
    default: queueData.repeatMode = .off
    }
    let loadRequest = GCKMediaLoadRequestDataBuilder()
    loadRequest.queueData = queueData.build()
    loadRequest.autoplay = NSNumber(value: autoplay)
    // Not on the queue data, where the receiver ignores it
    loadRequest.startTime = load.position.isFinite ? max(0, load.position) : 0
    let request = client.loadMedia(with: loadRequest.build())
    loadRequestId = request.requestID
    track(request)
  }

  /// Bounds the wait so a lost callback cannot stall the queue.
  private func track(_ request: GCKRequest) {
    request.delegate = self
    reconciler.requestAssigned(request.requestID)
    watchdog?.cancel()
    let work = DispatchWorkItem { [weak self] in
      guard let self else { return }
      self.run(self.reconciler.requestFailed(request.requestID, reason: "request timeout"))
    }
    watchdog = work
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.requestTimeout, execute: work)
  }

  private func recover(_ reason: String) {
    watchdog?.cancel()
    watchdog = nil
    NitroPlayerLogger.log("CastSessionManager", "Cast queue recovery: \(reason)")
    // A queue about to be adopted isn't known yet
    guard let core, !core.castAwaitingReceiver else { return }
    // Requests also fail as the connection goes, just before the SDK says the session is suspended
    DispatchQueue.main.async {
      guard !self.isSuspended else { return }
      core.playerQueue.async {
        core.loadCastQueue(
          autoplay: core.intendedToPlay,
          position: self.lastKnownRemotePosition)
      }
    }
  }

  fileprivate func observeReceiverQueue(_ client: GCKRemoteMediaClient) {
    let queue = client.mediaQueue
    let ids = (0..<queue.itemCount).map { queue.itemID(at: $0) }
    run(reconciler.queueObserved(ids))
    sweepVerification(queue)
  }

  /// Ids the SDK's rolling fetch window drops stay pending and are requested again.
  private func sweepVerification(_ queue: GCKMediaQueue) {
    let pending = reconciler.unverified
    guard !pending.isEmpty else { return }
    var requested = 0
    for (index, id) in reconciler.order.enumerated() where pending.contains(id) {
      if let item = queue.item(at: UInt(index), fetchIfNeeded: true) { verify(item) }
      requested += 1
      if requested >= 20 { break }
    }
  }

  fileprivate func verify(_ item: GCKMediaQueueItem?) {
    guard let item,
      let customData = item.mediaInformation.customData as? [String: Any],
      let trackId = customData["trackId"] as? String
    else { return }
    run(reconciler.verified(item.itemID, trackId: trackId))
  }

  /// Republish so playerQueue readers see the reconciled order.
  fileprivate func publishOrder() {
    let tracks = reconciler.orderedTrackIds.compactMap { catalog[$0] }
    guard !tracks.isEmpty, !reconciler.isAdopting else { return }
    withState { _loadedTracks = tracks }
  }
}

// MARK: - GCKRequestDelegate

extension CastSessionManager: GCKRequestDelegate {
  func requestDidComplete(_ request: GCKRequest) {
    defer { syncSleepMark() }
    watchdog?.cancel()
    watchdog = nil
    run(reconciler.requestCompleted(request.requestID))
    if let client = remoteClient { observeReceiverQueue(client) }
    // The load has created the receiver's new media: a play/pause made meanwhile can reach it now.
    if request.requestID == loadRequestId {
      loadRequestId = nil
      if let intent = playIntentDuringLoad {
        playIntentDuringLoad = nil
        if intent { remoteClient?.play() } else { remoteClient?.pause() }
      }
    }
  }

  func request(_ request: GCKRequest, didFailWithError error: GCKError) {
    clearLoadIntent(request)
    run(reconciler.requestFailed(request.requestID, reason: "request failed: \(error.code)"))
  }

  func request(_ request: GCKRequest, didAbortWith abortReason: GCKRequestAbortReason) {
    clearLoadIntent(request)
    run(reconciler.requestFailed(request.requestID, reason: "request aborted: \(abortReason.rawValue)"))
  }

  /// A failed load is reloaded by recovery with the core's current play intent, so drop ours.
  private func clearLoadIntent(_ request: GCKRequest) {
    guard request.requestID == loadRequestId else { return }
    loadRequestId = nil
    playIntentDuringLoad = nil
  }
}

// MARK: - GCKMediaQueueDelegate

extension CastSessionManager: GCKMediaQueueDelegate {
  func mediaQueueDidChange(_ queue: GCKMediaQueue) {
    if let client = remoteClient { observeReceiverQueue(client) }
    syncSleepMark()
  }

  func mediaQueue(_ queue: GCKMediaQueue, didUpdateItemsAtIndexes indexes: [NSNumber]) {
    for index in indexes {
      verify(queue.item(at: index.uintValue, fetchIfNeeded: false))
    }
    if reconciler.isAdopting { sweepVerification(queue) }
    syncSleepMark()
  }
}

// MARK: - GCKSessionManagerListener

extension CastSessionManager: GCKSessionManagerListener {
  func sessionManager(_ sessionManager: GCKSessionManager, didStart session: GCKSession) {
    handleSessionStarted(session, resumed: false)
  }

  func sessionManager(_ sessionManager: GCKSessionManager, didResumeSession session: GCKSession) {
    NitroPlayerLogger.note("cast session resumed")
    stopWaitingToLeave()
    // Resuming as the app left the screen
    if UIApplication.shared.applicationState == .background { appDidEnterBackground() }
    let was = suspension
    let pauses = pausesOnReturn
    suspension = .none
    pausesOnReturn = false
    guard case .left(let ends) = was else { return handleSessionStarted(session, resumed: true) }
    guard !ends else {
      sessionManager.endSessionAndStopCasting(true)
      return
    }
    core?.playerQueue.async { [weak self] in
      let phonePlays = self?.core?.intendedToPlay == true
      DispatchQueue.main.async {
        guard let self, session.connectionState == .connected else { return }
        if phonePlays {
          sessionManager.endSessionAndStopCasting(true)
        } else {
          self.handleSessionStarted(session, resumed: true)
          guard pauses else { return }
          self.heldCommands = [{ [weak core = self.core] in
            core?.playerQueue.async { core?.pauseOnQueue() }
          }]
        }
      }
    }
  }

  func sessionManager(
    _ sessionManager: GCKSessionManager, didSuspend session: GCKSession,
    with reason: GCKConnectionSuspendReason
  ) {
    NitroPlayerLogger.note("cast session suspended reason=\(reason.rawValue)")
    // Without a connection the SDK reads the position as 0
    stopProgressTimer()
    watchdog?.cancel()
    watchdog = nil
    playIntentDuringLoad = nil
    loadRequestId = nil
    heldCommands = []
    heldPlay = nil
    reconciler.sessionSuspended()
    if !isSuspended { suspension = .waiting }
    endBackgroundTask()
  }

  func sessionManager(_ sessionManager: GCKSessionManager, willEnd session: GCKSession) {
    (session as? GCKCastSession)?.remoteMediaClient?.remove(self)
  }

  func sessionManager(_ sessionManager: GCKSessionManager, didEnd session: GCKSession, withError error: Error?) {
    NitroPlayerLogger.note("cast session ended error=\((error as NSError?)?.code ?? 0)")
    suspension = .none
    pausesOnReturn = false
    endBackgroundTask()
    handleSessionLeft(session)
  }

  private func handleSessionLeft(_ session: GCKSession?) {
    // Left while suspended, the receiver may have stopped for the timer since
    if isSleepDue || (isSuspended && sleepMark.map { $0.reachedAt <= Date() } ?? false) { finishSleep(playing: false) }
    forgetSleepMarks()
    stopProgressTimer()
    (session as? GCKCastSession)?.remoteMediaClient?.remove(self)
    (session as? GCKCastSession)?.remoteMediaClient?.mediaQueue.remove(self)
    stopWaitingToLeave()
    heldCommands = []
    heldPlay = nil
    needsSync = false
    awaitsFirstStatus = false
    watchdog?.cancel()
    watchdog = nil
    // The handler runs asynchronously, so hand it a snapshot taken before the reset.
    let snapshot = CastTransferSnapshot(
      trackId: currentRemoteTrackId, position: lastKnownRemotePosition)
    reconciler.sessionEnded()
    catalog = [:]
    playIntentDuringLoad = nil
    loadRequestId = nil
    withState {
      _lastCurrentTrackId = nil
      _loadedTracks = []
      _hasLoadedMedia = false
      _cachedPlaybackState = .stopped
      _lastEmittedPlaybackState = nil
    }
    core?.handleCastDisconnected(snapshot)
    emitCastStateAfterMove()
  }

  private func handleSessionStarted(_ session: GCKSession, resumed: Bool) {
    (session as? GCKCastSession)?.remoteMediaClient?.add(self)
    (session as? GCKCastSession)?.remoteMediaClient?.mediaQueue.add(self)
    suspension = .none
    awaitsFirstStatus = resumed
    playIntentDuringLoad = nil
    loadRequestId = nil
    if resumed {
      run(reconciler.sessionResumed())
    } else {
      forgetSleepMarks()
      reconciler.sessionEnded()
      catalog = [:]
      heldCommands = []
      needsSync = false
    }
    startProgressTimer()
    core?.handleCastConnected(resumed: resumed)
    emitCastStateAfterMove()
    if resumed { remoteClient?.requestStatus() }
  }
}

// MARK: - Suspended sessions

extension CastSessionManager {

  @objc fileprivate func appDidEnterBackground() {
    isInBackground = true
    syncSleepMark()
    stopWaitingToLeave()
    if isSuspended {
      // Stale by the time the app is next open
      heldCommands = []
      heldPlay = nil
      pausesOnReturn = false
    }
    let connection = GCKCastContext.sharedInstance().sessionManager.connectionState
    guard connection == .connected || connection == .connecting else { return }
    suspendWork?.cancel()
    endBackgroundTask()
    backgroundTask = UIApplication.shared.beginBackgroundTask(withName: "Cast session") { [weak self] in
      self?.suspendSession()
    }
    let work = DispatchWorkItem { [weak self] in self?.suspendSession() }
    suspendWork = work
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.backgroundStay, execute: work)
  }

  @objc fileprivate func appWillEnterForeground() {
    isInBackground = false
    syncSleepMark()
    suspendWork?.cancel()
    endBackgroundTask()
    leaveUnlessResumed()
  }

  private func suspendSession() {
    suspendWork?.cancel()
    GCKCastContext.sharedInstance().sessionManager.suspendSession(with: .appBackgrounded)
    // Once the SDK has closed the connection, or if there was nothing to close
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.endBackgroundTask() }
  }

  private func endBackgroundTask() {
    guard backgroundTask != .invalid else { return }
    UIApplication.shared.endBackgroundTask(backgroundTask)
    backgroundTask = .invalid
  }

  private func leaveUnlessResumed() {
    guard leaveWork == nil, case .waiting = suspension else { return }
    let work = DispatchWorkItem { [weak self] in self?.leaveSuspendedSession(ending: false) }
    leaveWork = work
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.resumeWait, execute: work)
  }

  private func stopWaitingToLeave() {
    leaveWork?.cancel()
    leaveWork = nil
  }

  /// Playback goes back to the phone. The session itself stays: ended while suspended, the SDK never finishes ending
  /// it and starts no other until the app is relaunched. It's ended, or followed again, once it resumes.
  private func leaveSuspendedSession(ending: Bool) {
    NitroPlayerLogger.note("cast session left while suspended ending=\(ending)")
    let play = heldPlay
    suspension = .left(ends: ending)
    handleSessionLeft(GCKCastContext.sharedInstance().sessionManager.currentCastSession)
    pausesOnReturn = play == false
    guard play == true, let core else { return }
    core.playerQueue.async { core.playOnQueue() }
  }
}

// MARK: - GCKRemoteMediaClientListener

extension CastSessionManager: GCKRemoteMediaClientListener {
  func remoteMediaClient(_ client: GCKRemoteMediaClient, didUpdate mediaStatus: GCKMediaStatus?) {
    guard let core else { return }

    let hasMedia = mediaStatus?.mediaInformation != nil
    let state = mapPlayerState(mediaStatus?.playerState ?? .unknown)

    // Checked again on the player queue
    if core.castAwaitingReceiver {
      guard mediaStatus != nil else { return }
      let trackId = currentRemoteTrackId(mediaStatus)
      core.playerQueue.async {
        core.adoptReceiver(trackId: trackId, playing: state == .playing || state == .buffering)
      }
      return
    }
    // The receiver still reports the song before the one it's been asked to load
    if reconciler.hasUnfinishedLoad, let trackId = currentRemoteTrackId(mediaStatus),
      trackId != currentRemoteTrackId {
      return
    }
    // A reload starts from here, and after a suspension the last tick is long past
    let position = client.approximateStreamPosition()
    if hasPosition(mediaStatus), position.isFinite {
      withState { _lastKnownRemotePosition = position }
    }

    // Track change — core state mutations must run on the player queue.
    if let track = currentRemoteTrack(mediaStatus) {
      let previousId: String? = withState {
        let prev = _lastCurrentTrackId
        _lastCurrentTrackId = track.id
        _hasLoadedMedia = hasMedia
        _cachedPlaybackState = state
        return prev
      }
      if previousId != track.id {
        core.playerQueue.async {
          core.emitCastTrackChange(track, previousTrackId: previousId)
        }
      }
    } else {
      withState {
        _hasLoadedMedia = hasMedia
        _cachedPlaybackState = state
      }
    }

    observeReceiverQueue(client)
    if let status = mediaStatus {
      verify(status.queueItem(withItemID: status.currentItemID))
      if status.preloadedItemID != kGCKMediaQueueInvalidItemID {
        verify(status.queueItem(withItemID: status.preloadedItemID))
      }
    }

    // Before the state, which the app would take for the end of the queue
    noticeSleepStop(client, mediaStatus)

    // Playback state — only forward actual changes (status updates are frequent).
    let stateChanged: Bool = withState {
      guard _lastEmittedPlaybackState != state else { return false }
      _lastEmittedPlaybackState = state
      return true
    }
    if stateChanged {
      core.emitCastPlaybackState(state)
    }

    if awaitsFirstStatus {
      awaitsFirstStatus = false
      let commands = heldCommands
      heldCommands = []
      for command in commands { command() }
      if needsSync, hasMedia { core.playerQueue.async { core.syncCastQueueAfterCurrent() } }
      needsSync = false
    }
    syncSleepMark()
  }
}

// MARK: - Sleep timer

extension CastSessionManager {

  private func sendRepeatMode() {
    let mode: GCKMediaRepeatMode
    switch requestedRepeatMode {
    case .track: mode = holdsRepeatOff ? .off : .single
    case .playlist: mode = holdsRepeatOff ? .off : .all
    default: mode = .off
    }
    remoteClient?.queueSetRepeatMode(mode)
  }

  private func forgetSleepMarks() {
    sleepMark = nil
    staleSleepMarks = []
    sleepSkipsFrom = nil
    holdsRepeatOff = false
  }

  /// Tells the receiver where to pause, or no longer to, as the queue, the song and the timer change.
  fileprivate func syncSleepMark() {
    guard sleepStop != nil || sleepMark != nil || !staleSleepMarks.isEmpty || holdsRepeatOff,
      !isSuspended, !awaitsFirstStatus, !reconciler.isAdopting, !reconciler.hasUnfinishedLoad,
      let client = remoteClient, let status = client.mediaStatus, hasPosition(status),
      status.loadingItemID == kGCKMediaQueueInvalidItemID
    else { return }
    let playing = status.currentItemID
    if let from = sleepSkipsFrom {
      guard playing != from else { return }
      sleepSkipsFrom = nil
    }
    let order = reconciler.order
    let trackOf = reconciler.trackOf
    let queue = order.map { id -> CastSleepPlan.Item in
      let trackId = trackOf[id] ?? ""
      return CastSleepPlan.Item(id: id, trackId: trackId, duration: catalog[trackId]?.duration ?? 0)
    }
    let position = client.approximateStreamPosition()
    let plan = CastSleepPlan.make(
      stop: sleepStop, queue: queue, currentId: playing, position: position.isFinite ? position : 0,
      repeatMode: requestedRepeatMode, looksAhead: isInBackground && status.playerState != .paused, now: Date())

    if plan.mark?.item != sleepMark?.item {
      // Its details can still be on their way, and it's marked once they're here
      let marked = plan.mark.map { queueItem($0.item, in: client, autoplay: false) }
      if case .some(.none) = marked { return }
      if let old = sleepMark?.item { staleSleepMarks.insert(old) }
      if let new = plan.mark?.item { staleSleepMarks.remove(new) }
      if let item = marked ?? nil { client.queueUpdate([item]) }
      NitroPlayerLogger.note("cast sleep mark item=\(plan.mark.map { "\($0.item)" } ?? "none")")
    }
    sleepMark = plan.mark
    if holdsRepeatOff != plan.needsRepeatOff {
      holdsRepeatOff = plan.needsRepeatOff
      sendRepeatMode()
    }
    unmark(staleSleepMarks.filter { $0 != playing }, in: client)
  }

  private func queueItem(_ id: CastItemID, in client: GCKRemoteMediaClient, autoplay: Bool) -> GCKMediaQueueItem? {
    guard let index = reconciler.order.firstIndex(of: id),
      let item = client.mediaStatus?.queueItem(withItemID: id)
        ?? client.mediaQueue.item(at: UInt(index), fetchIfNeeded: true)
    else { return nil }
    let builder = GCKMediaQueueItemBuilder(mediaQueueItem: item)
    builder.autoplay = autoplay
    return builder.build()
  }

  private func unmark(_ ids: Set<CastItemID>, in client: GCKRemoteMediaClient) {
    guard !ids.isEmpty else { return }
    let held = ids.filter { reconciler.order.contains($0) }
    let items = held.compactMap { queueItem($0, in: client, autoplay: true) }
    // Ones no longer in the queue have nothing to undo; the rest wait for their details
    staleSleepMarks.subtract(ids.subtracting(held))
    staleSleepMarks.subtract(items.map(\.itemID))
    if !items.isEmpty { client.queueUpdate(items) }
  }

  /// A skip onto the marked song plays it, and the timer marks a later one.
  private func unmarkForSkip() {
    guard let mark = sleepMark, let client = remoteClient, let playing = client.mediaStatus?.currentItemID,
      mark.before == [playing]
    else { return }
    sleepMark = nil
    staleSleepMarks.insert(mark.item)
    unmark([mark.item], in: client)
    sleepSkipsFrom = playing
    // A skip the receiver never made
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.requestTimeout) { [weak self] in
      guard let self, self.sleepSkipsFrom == playing else { return }
      self.sleepSkipsFrom = nil
      self.syncSleepMark()
    }
  }

  /// The receiver got to where it was told to stop.
  private func noticeSleepStop(_ client: GCKRemoteMediaClient, _ status: GCKMediaStatus?) {
    guard let stop = sleepStop, let status else { return }
    let queueOver = status.playerState == .idle && status.idleReason == .finished
    let endsAnyway: Bool
    if case .at = stop { endsAnyway = holdsRepeatOff } else { endsAnyway = true }
    let reached = hasPosition(status) && sleepMark.map { !$0.before.contains(status.currentItemID) } ?? false
    if reached || (queueOver && endsAnyway) {
      // Back from a suspension, music that plays was started again by the listener
      let plays = status.playerState == .playing || status.playerState == .buffering
      if reached, plays, !awaitsFirstStatus { client.pause() }
      finishSleep(playing: awaitsFirstStatus && plays)
    } else if isSleepDue {
      settleDueSleep(resumed: awaitsFirstStatus)
    }
  }

  private func settleDueSleep(resumed: Bool) {
    isSleepDue = false
    let state = remoteClient?.mediaStatus?.playerState
    let plays = state == .playing || state == .buffering
    // Resumed with no mark, the receiver was never told to stop, and the time is long past
    guard plays, !resumed || sleepMark != nil else { return finishSleep(playing: plays) }
    sleepStop = .currentTrackEnd
    core?.castSleepWaitsForTrackEnd()
    syncSleepMark()
  }

  private func finishSleep(playing: Bool) {
    let stop = sleepStop
    sleepStop = nil
    isSleepDue = false
    core?.castSleepEnded(stop, playing: playing)
    syncSleepMark()
  }
}
#endif
