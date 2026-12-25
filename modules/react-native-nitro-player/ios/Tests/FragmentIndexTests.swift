import XCTest
@testable import NitroPlayer

/// AVFoundation opens a whole-song preview from a playlist made out of the file's own index.
final class FragmentIndexTests: XCTestCase {
  private func big(_ value: Int, _ width: Int = 4) -> [UInt8] {
    (0..<width).reversed().map { UInt8(value >> ($0 * 8) & 0xff) }
  }

  private func box(_ type: String, _ body: [UInt8]) -> [UInt8] { big(body.count + 8) + Array(type.utf8) + body }

  /// A header of 40 bytes, an index of `entries` (size, ticks of 1/1000 s), then the first fragment's start.
  private func file(version: Int = 0, gap: Int = 0, entries: [(Int, Int)]) -> Data {
    let width = version == 0 ? 4 : 8
    let index = big(version, 1) + big(0, 3) + big(1) + big(1000) + big(0, width) + big(gap, width) + big(0, 2)
      + big(entries.count, 2) + entries.flatMap { big($0.0) + big($0.1) + big(0x9000_0000) }
    return Data(box("ftyp", big(0, 8)) + box("moov", big(0, 16)) + box("sidx", index) + box("moof", big(0, 8)))
  }

  func testListsEachFragmentWhereItIs() throws {
    let index = try XCTUnwrap(FragmentIndex(file(entries: [(5000, 9948), (4000, 2500)])))

    XCTAssertEqual(index.headerSize, 40)
    XCTAssertEqual(index.fragments, [
      .init(offset: 96, size: 5000, seconds: 9.948), .init(offset: 5096, size: 4000, seconds: 2.5),
    ])
    XCTAssertEqual(index.playlist(for: URL(string: "https://home.example/previews?a=1&b=2")!), """
      #EXTM3U
      #EXT-X-VERSION:7
      #EXT-X-TARGETDURATION:10
      #EXT-X-PLAYLIST-TYPE:VOD
      #EXT-X-INDEPENDENT-SEGMENTS
      #EXT-X-MAP:URI="https://home.example/previews?a=1&b=2",BYTERANGE="40@0"
      #EXTINF:9.94800,
      #EXT-X-BYTERANGE:5000@96
      https://home.example/previews?a=1&b=2
      #EXTINF:2.50000,
      #EXT-X-BYTERANGE:4000@5096
      https://home.example/previews?a=1&b=2
      #EXT-X-ENDLIST

      """)
  }

  func testReadsTheLongerIndexAndTheGapAfterIt() throws {
    let index = try XCTUnwrap(FragmentIndex(file(version: 1, gap: 500, entries: [(5000, 9948)])))

    XCTAssertEqual(index.fragments, [.init(offset: 592, size: 5000, seconds: 9.948)])
  }

  func testLeavesAFileWithoutAWholeIndexAsItIs() {
    let whole = file(entries: [(5000, 9948), (4000, 2500)])

    XCTAssertNil(FragmentIndex(Data()))
    XCTAssertNil(FragmentIndex(Data(box("ftyp", big(0, 8)) + box("moov", big(0, 16)))))
    XCTAssertNil(FragmentIndex(whole.prefix(80)), "cut off inside the index")
    XCTAssertNil(FragmentIndex(file(entries: [(0x8000_0000 + 5000, 9948)])), "an index of indexes")
    XCTAssertNil(FragmentIndex(Data([0, 0, 0, 0, 1, 2, 3, 4])), "not an MP4")
  }

  func testListsTheStreamOnceForEachCopy() throws {
    let index = try XCTUnwrap(FragmentIndex(file(entries: [(5000, 1000), (3000, 1000)])))

    XCTAssertEqual(index.mainPlaylist(copies: 2), """
      #EXTM3U
      #EXT-X-VERSION:7
      #EXT-X-STREAM-INF:BANDWIDTH=32000
      copy0.m3u8
      #EXT-X-STREAM-INF:BANDWIDTH=32000
      copy1.m3u8

      """)
  }
}
