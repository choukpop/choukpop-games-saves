import json
import shlex
import shutil
import sys
import threading
from pathlib import Path

import webview
from winpty import PtyProcess


# CONFIGURATION

APP_FILE = sys.executable if getattr(sys, "frozen", False) else __file__

SCRIPTS_FOLDER = Path(APP_FILE).resolve().parent

SCRIPTS = {
    "backup": "games_backups/backup_games.js",
    "calendar": "meals_calendar_alone/alone_time.js",
}


HTML = """
<!DOCTYPE html>
<html lang="pt">
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/css/xterm.css">
<script src="https://cdn.jsdelivr.net/npm/@xterm/xterm@5.5.0/lib/xterm.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@xterm/addon-fit@0.10.0/lib/addon-fit.js"></script>
<style>
    :root { --background: #14202b; --panel: #1e3040; --text: #e8f1f5; --accent: #5fd3c6; }

    * { box-sizing: border-box; }

    html, body { height: 100%; margin: 0; background: var(--background); color: var(--text); font-family: "Segoe UI", sans-serif; }

    [hidden] { display: none !important; }

    #menu { max-width: 460px; margin: 0 auto; padding: 56px 24px; }

    h1 { font-size: 30px; margin: 0 0 32px; }

    button { font: inherit; color: var(--text); background: var(--panel); border: 1px solid transparent; border-radius: 6px; padding: 9px 16px; cursor: pointer; }

    button:hover, button:focus-visible { border-color: var(--accent); }

    .main-button { display: block; width: 100%; text-align: left; font-size: 19px; padding: 20px; margin-bottom: 14px; border-left: 4px solid var(--accent); }

    input { font: inherit; width: 100%; margin-top: 6px; padding: 9px 12px; color: var(--text); background: var(--panel); border: 1px solid #38536b; border-radius: 6px; }

    #session { height: 100%; display: flex; flex-direction: column; }

    header { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--panel); }

    header button { background: var(--background); }

    #terminal { flex: 1; min-height: 0; padding: 10px; background: #0c0c0c; }
</style>
</head>
<body>
<main id="menu">
    <h1>ChouKpop Tools</h1>

    <button class="main-button" onclick="startScript('backup', 'Backup Games')">Backup Games</button>

    <button class="main-button" onclick="startScript('calendar', 'Calendário de refeições')">Calendário de refeições</button>

    <label>Argumentos do calendário (opcional)
        <input id="arguments" placeholder='--complete "#1"'>
    </label>
</main>

<section id="session" hidden>
    <header>
        <strong id="title"></strong>
        <button id="back" onclick="goBack()"></button>
    </header>

    <div id="terminal"></div>
</section>

<script>
    const element = (id) => document.getElementById(id);

    let terminal = null;
    let fitAddon = null;
    let isRunning = false;
    let isConfirmingStop = false;

    function createTerminal() {
        terminal = new Terminal({ fontFamily: "Cascadia Mono, Consolas, monospace", fontSize: 14, cursorBlink: true });
        fitAddon = new FitAddon.FitAddon();
        terminal.loadAddon(fitAddon);
        terminal.open(element("terminal"));
        terminal.onData((data) => pywebview.api.send_input(data));
        terminal.onResize((size) => pywebview.api.resize(size.rows, size.cols));
    }

    async function startScript(scriptKey, title) {
        if (isRunning) return;

        const argumentsText = scriptKey === "calendar" ? element("arguments").value : "";

        element("menu").hidden = true;
        element("session").hidden = false;
        element("title").textContent = title;
        element("back").textContent = "Parar script";
        isRunning = true;
        isConfirmingStop = false;

        if (terminal) terminal.dispose();
        createTerminal();
        fitAddon.fit();
        terminal.focus();

        const errorMessage = await pywebview.api.start(scriptKey, argumentsText, terminal.rows, terminal.cols);

        if (errorMessage) {
            terminal.write(errorMessage);
            processFinished();
        }
    }

    function processFinished() {
        isRunning = false;
        element("back").textContent = "Voltar ao menu";
    }

    async function goBack() {
        if (isRunning && !isConfirmingStop) {
            isConfirmingStop = true;
            element("back").textContent = "Carrega outra vez para parar";
            terminal.focus();
            return;
        }

        await pywebview.api.stop();
        isRunning = false;
        element("session").hidden = true;
        element("menu").hidden = false;
    }

    window.addEventListener("resize", () => {
        if (fitAddon && !element("session").hidden) fitAddon.fit();
    });
</script>
</body>
</html>
"""


class Api:

    def __init__(self):
        self._window = None
        self._process = None

    def start(self, script_key, arguments_text, rows, columns):
        self.stop()

        node_path = shutil.which("node")

        if node_path is None:
            return "Node.js não encontrado. Instala-o e volta a abrir a app."

        script_path = SCRIPTS_FOLDER / SCRIPTS[script_key]

        if not script_path.is_file():
            return f"Script não encontrado: {script_path}"

        try:
            extra_arguments = shlex.split(arguments_text)

            self._process = PtyProcess.spawn(
                [node_path, str(script_path), *extra_arguments],
                cwd=str(script_path.parent),
                dimensions=(rows, columns),
            )
        except (ValueError, OSError) as error:
            return f"Não foi possível iniciar: {error}"

        threading.Thread(target=self._read_output, args=(self._process,), daemon=True).start()

        return ""

    def _read_output(self, process):
        while True:
            try:
                output = process.read(4096)
            except (EOFError, OSError):
                break

            if process is not self._process:
                return

            self._window.evaluate_js(f"terminal.write({json.dumps(output)})")

        if process is self._process:
            self._window.evaluate_js("processFinished()")

    def send_input(self, data):
        if self._process and self._process.isalive():
            self._process.write(data)

    def resize(self, rows, columns):
        if self._process and self._process.isalive():
            self._process.setwinsize(rows, columns)

    def stop(self):
        process, self._process = self._process, None

        if process and process.isalive():
            process.terminate(force=True)


if __name__ == "__main__":
    api = Api()

    api._window = webview.create_window("ChouKpop Tools", html=HTML, js_api=api, width=1000, height=700)

    webview.start()

    api.stop()