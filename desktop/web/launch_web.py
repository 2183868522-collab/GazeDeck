"""Serve the GazeDeck workbench locally, with optional native SoundCraft control."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser
from functools import partial

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / 'public'
sys.path.insert(0, str(ROOT))  # Embedded Python ignores the script's directory.
from serve import BridgeError, Handler, PORT, SOUNDCRAFT_PORT, Server, user_data_root


def pick_project():
    """Use the native Windows dialog. Never take a local path from the browser."""
    if os.name != 'nt':
        raise BridgeError('windows_only', '工程选择需要 Windows。')
    import ctypes as c
    from ctypes import wintypes as w

    class OpenFileName(c.Structure):
        _fields_ = [
            ('lStructSize', w.DWORD), ('hwndOwner', w.HWND), ('hInstance', w.HINSTANCE),
            ('lpstrFilter', w.LPCWSTR), ('lpstrCustomFilter', w.LPWSTR),
            ('nMaxCustFilter', w.DWORD), ('nFilterIndex', w.DWORD),
            ('lpstrFile', w.LPWSTR), ('nMaxFile', w.DWORD),
            ('lpstrFileTitle', w.LPWSTR), ('nMaxFileTitle', w.DWORD),
            ('lpstrInitialDir', w.LPCWSTR), ('lpstrTitle', w.LPCWSTR),
            ('Flags', w.DWORD), ('nFileOffset', w.WORD), ('nFileExtension', w.WORD),
            ('lpstrDefExt', w.LPCWSTR), ('lCustData', w.LPARAM), ('lpfnHook', w.LPVOID),
            ('lpTemplateName', w.LPCWSTR), ('pvReserved', w.LPVOID),
            ('dwReserved', w.DWORD), ('FlagsEx', w.DWORD),
        ]

    dialog = c.WinDLL('comdlg32')
    buf = c.create_unicode_buffer(32768)
    options = OpenFileName(lStructSize=c.sizeof(OpenFileName),
                           lpstrFile=c.cast(buf, w.LPWSTR), nMaxFile=len(buf),
                           lpstrTitle='GazeDeck · Select SoundCraft project',
                           lpstrFilter='SoundCraft Project (*.scraft)\0*.scraft\0\0',
                           nFilterIndex=1)
    # Explorer, existing file and directory, keep current directory, hide read-only.
    options.Flags = 0x80000 | 0x1000 | 0x800 | 0x8 | 0x4
    if dialog.GetOpenFileNameW(c.byref(options)):
        return Path(buf.value)
    if dialog.CommDlgExtendedError():
        raise BridgeError('dialog_error', '无法打开工程选择窗口。', 500)
    return None


class Launcher:
    def __init__(self, bridge):
        self.bridge = bridge
        self.home = user_data_root() / 'Web'
        self.settings = self.home / 'project.json'
        self.demo = self.home / 'Demo' / 'GazeDeck Demo.scraft'
        self.lock = threading.Lock()
        self.player = None

    def selected(self):
        try:
            path = json.loads(self.settings.read_text(encoding='utf-8'))['path']
            if not isinstance(path, str) or not Path(path).is_absolute() or Path(path).suffix.lower() != '.scraft':
                raise ValueError
            return Path(path)
        except FileNotFoundError:
            return self.demo
        except (ValueError, OSError, TypeError, KeyError) as exc:
            raise BridgeError('invalid_project', '请在连接诊断中重新选择工程或使用双轨示例。') from exc

    def project(self):
        path = self.selected()
        return {'demo': path == self.demo, 'path': path.name}

    def choose(self):
        path = pick_project()
        if path is None:
            return None
        if not path.is_absolute() or path.suffix.lower() != '.scraft' or not path.is_file():
            raise BridgeError('invalid_project', '请选择有效的 .scraft 工程文件。')
        self.home.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=self.home) as folder:
            temp = Path(folder) / 'project.json'
            temp.write_text(json.dumps({'path': str(path)}), encoding='utf-8')
            temp.replace(self.settings)
        return self.project()

    def use_demo(self):
        self.settings.unlink(missing_ok=True)
        return self.project()

    def prepare_demo(self):
        # Copy the project and its audio as a unit, preserving any user edits.
        self.home.mkdir(parents=True, exist_ok=True)
        if self.demo.parent.exists():
            raise BridgeError('missing_demo', '本机示例目录中缺少工程，请在连接诊断中选择可用工程。', 409)
        with tempfile.TemporaryDirectory(dir=self.home) as folder:
            stage = shutil.copytree(ROOT / 'demo', Path(folder) / 'Demo')
            stage.rename(self.demo.parent)

    def ready(self):
        try:
            status = self.bridge.call('ui.inspect', timeout=2.5)['result']
        except BridgeError as exc:
            if isinstance(exc.__cause__, ConnectionRefusedError):
                return False
            raise BridgeError('port_busy', '无法确认控制端口上的 SoundCraft，请检查端口或稍后重试。', 503) from exc
        info = status.get('soundcraft_updates') if isinstance(status, dict) else None
        if (not isinstance(info, dict) or info.get('version') != '0.21.0'
                or info.get('startup_check') is not False or not isinstance(status.get('playing'), bool)):
            raise BridgeError('incompatible', '请保存并关闭旧版 SoundCraft，重试连接以启动配套控制版。', 409)
        return True

    def ensure(self):
        if self.ready():
            return
        exe = ROOT / 'soundcraft' / 'soundcraft.exe'
        if os.name != 'nt' or not exe.is_file():
            raise BridgeError('no_runtime', '请使用包含 SoundCraft 的 Windows 完整网页版。')
        path = self.selected()
        if path == self.demo and not path.is_file():
            self.prepare_demo()
        if not path.is_file():
            raise BridgeError('missing_project', '找不到已保存的工程，请在连接诊断中重新选择工程。')
        if self.player is None or self.player.poll() is not None:
            # SoundCraft owns an editable project and may outlive this server.
            self.player = subprocess.Popen(
                [exe, '--control', str(self.bridge.port), path], cwd=path.parent,
                env={**os.environ, 'SOUNDCRAFT_CONFIG_DIR': str(self.home / 'SoundCraft')},
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                creationflags=subprocess.CREATE_NEW_PROCESS_GROUP)
        deadline = time.monotonic() + 25
        while time.monotonic() < deadline:
            if self.ready():
                return
            if self.player.poll() is not None:
                break
            time.sleep(.35)
        raise BridgeError('not_ready', '请查看 SoundCraft 的工程或音频设备提示，再重试连接。', 503)


class WebHandler(Handler):
    def end_headers(self):
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        super().end_headers()

    def do_POST(self):
        if not self.path.startswith('/api/local/'):
            return super().do_POST()
        launcher = self.server.launcher
        actions = {'/api/local/project': launcher.project, '/api/local/choose': launcher.choose,
                   '/api/local/demo': launcher.use_demo, '/api/local/ensure': launcher.ensure}
        try:
            self.check_origin()
            if (self.headers.get('Origin') != 'http://' + self.headers.get('Host', '')
                    or self.headers.get('X-GazeDeck-Local') != '1'
                    or self.headers.get('Sec-Fetch-Site', 'same-origin') != 'same-origin'):
                raise BridgeError('forbidden_origin', '请在本机 GazeDeck 页面操作。', 403)
            if self.path not in actions or self.headers.get('Content-Length', '0') != '0' or 'Transfer-Encoding' in self.headers:
                raise BridgeError('invalid_request', '不支持此操作。')
            if not launcher.lock.acquire(blocking=False):
                raise BridgeError('busy', '请先完成当前的工程选择或连接。', 409)
            try:
                result = actions[self.path]()
            finally:
                launcher.lock.release()
        except BridgeError as error:
            return self.api_error(error)
        except OSError:
            return self.api_error(BridgeError('local_io', '请检查安装目录、工程及本机文件读写权限。', 500))
        self.api_json(200, {'ok': True, 'result': result})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('port', type=int, nargs='?', default=PORT)
    parser.add_argument('--soundcraft-port', type=int, default=SOUNDCRAFT_PORT)
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    if args.port == args.soundcraft_port or not all(1 <= p <= 65535 for p in (args.port, args.soundcraft_port)):
        parser.error('请使用两个不同的有效端口。')
    if not all((PUBLIC / f).is_file() for f in ('index.html', 'web-local.js')):
        parser.error('找不到网页文件，请完整解压 GazeDeck 网页版。')
    try:
        server = Server(('127.0.0.1', args.port), partial(WebHandler, directory=str(PUBLIC)),
                        soundcraft_port=args.soundcraft_port)
    except OSError as exc:
        parser.error(f'无法启动本机服务，请检查端口 {args.port} 是否已被占用。{exc}')
    with server:
        server.launcher = Launcher(server.soundcraft)
        url = f'http://localhost:{args.port}/index.html'
        print(f'GazeDeck Web  {url}\nKeep this window open. Press Ctrl+C to stop.', flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
