//
//  Logger.swift
//  NitroPlayer
//
//  Created by Ritesh Shukla on 18/02/26.
//

import Foundation

class NitroPlayerLogger {
    #if DEBUG
    static var isEnabled = true
    #else
    static var isEnabled = false
    #endif

    static func log(_ header: String = "NitroPlayer", _ message: @autoclosure () -> String) {
        if isEnabled {
            print("[\(header)] \(message())")
        }
    }

    /// Recovery decisions, kept in release builds too: a restart, a rebuild or a give-up leaves a
    /// line the app can hand over with a report. Lines carry ids, seconds and reasons only, never a
    /// URL, a header or a title.
    private static let noteQueue = DispatchQueue(label: "com.nitroplayer.notes", qos: .utility)
    private static let noteFileLimit = 64 * 1024
    private static let noteLinesKept = 200
    private static let noteFile: URL? = FileManager.default
        .urls(for: .cachesDirectory, in: .userDomainMask).first?
        .appendingPathComponent("player-engine.log")
    private static let noteTimeFormatter: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    static func note(_ message: @autoclosure () -> String) {
        let text = message()
        let now = Date()
        if isEnabled { print("[Note] \(text)") }
        noteQueue.async {
            guard let file = noteFile,
                let line = "\(noteTimeFormatter.string(from: now)) ios \(text)\n".data(using: .utf8)
            else { return }
            if let handle = try? FileHandle(forWritingTo: file) {
                defer { try? handle.close() }
                guard let end = try? handle.seekToEnd() else { return }
                try? handle.write(contentsOf: line)
                if end > UInt64(noteFileLimit) { trimNotes(file) }
            } else {
                try? line.write(to: file, options: .atomic)
            }
        }
    }

    private static func trimNotes(_ file: URL) {
        guard let text = try? String(contentsOf: file, encoding: .utf8) else { return }
        let kept = text.split(separator: "\n").suffix(noteLinesKept).joined(separator: "\n") + "\n"
        try? kept.write(to: file, atomically: true, encoding: .utf8)
    }
}
