import AppKit

final class Launcher: NSObject, NSApplicationDelegate {
    var opening = false
    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        let item = NSMenuItem()
        menu.addItem(item)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "Quit " + (Bundle.main.infoDictionary!["CFBundleName"] as! String), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        item.submenu = appMenu
        NSApp.mainMenu = menu
        openApp()
    }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        openApp()
        return true
    }
    // The Node.js to run: the one it was built with; if that is gone (Node.js was upgraded or moved), where
    // Homebrew and the nodejs.org installer put it; last, whatever the person's own Terminal finds.
    func nodePath() -> String? {
        let files = FileManager.default
        var places: [String] = []
        if let built = Bundle.main.infoDictionary!["AppNodePath"] as? String { places.append(built) }
        places += ["/opt/homebrew/bin/node", "/usr/local/bin/node"]
        for place in places where files.isExecutableFile(atPath: place) { return place }
        let shell = Process()
        let out = Pipe()
        shell.executableURL = URL(fileURLWithPath: "/bin/zsh")
        shell.arguments = ["-l", "-c", "command -v node"]
        shell.standardOutput = out
        shell.standardError = FileHandle.nullDevice
        let done = DispatchSemaphore(value: 0)
        shell.terminationHandler = { _ in done.signal() }
        do { try shell.run() } catch { return nil }
        if done.wait(timeout: .now() + 10) == .timedOut { shell.terminate(); return nil }
        let text = String(data: out.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
        if let found = text.split(separator: "\n").map(String.init).last(where: { $0.hasPrefix("/") }),
           files.isExecutableFile(atPath: found) { return found }
        return nil
    }
    func openApp() {
        guard !opening else { return }
        opening = true
        DispatchQueue.global().async {
            let process = Process()
            let errors = Pipe()
            var message: String? = nil
            if let node = self.nodePath() {
                process.executableURL = URL(fileURLWithPath: node)
            } else {
                message = "Node.js was not found on this Mac. Ask Claude to install Node.js again, then open Sovran Central."
            }
            process.arguments = [(Bundle.main.infoDictionary!["AppProjectPath"] as! String) + "/scripts/desktop-server.js", (Bundle.main.infoDictionary!["AppMode"] as? String) ?? "personal"]
            process.standardError = errors
            if message == nil {
                do {
                    try process.run()
                    process.waitUntilExit()
                    if process.terminationStatus != 0 {
                        message = String(data: errors.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8)
                    }
                } catch { message = error.localizedDescription }
            }
            DispatchQueue.main.async {
                self.opening = false
                if let message = message {
                    NSApp.activate(ignoringOtherApps: true)
                    let alert = NSAlert()
                    alert.messageText = "\(Bundle.main.infoDictionary!["CFBundleName"] as! String) could not open"
                    alert.informativeText = message
                    alert.runModal()
                    return
                }
                let url = URL(string: "http://127.0.0.1:" + ((Bundle.main.infoDictionary!["AppPort"] as? String) ?? "3000") + "/")!
                if let dia = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "company.thebrowser.dia") {
                    NSWorkspace.shared.open([url], withApplicationAt: dia, configuration: NSWorkspace.OpenConfiguration())
                } else { NSWorkspace.shared.open(url) }
            }
        }
    }
}
let app = NSApplication.shared
let delegate = Launcher()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
