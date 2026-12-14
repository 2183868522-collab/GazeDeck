"""Build the offline, current-user Windows x64 MSI from a clean staging directory."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import NamedTemporaryFile, TemporaryDirectory
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
import uuid
import xml.etree.ElementTree as ET
from zipfile import ZipFile

from demo_project import build_demo

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
METADATA = json.loads((HERE / 'package.json').read_text())
VERSION = METADATA['version']
CACHE = Path(os.environ['LOCALAPPDATA']) / 'GazeDeckBuildCache'
DEPENDENCIES = {
    'electron': ('https://github.com/electron/electron/releases/download/v45.6.1/electron-v45.6.1-win32-x64.zip',
                 'e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d'),
    'python': ('https://www.python.org/ftp/python/3.14.8/python-3.14.8-embed-amd64.zip',
               'a93abe456ab01bd96d7a085b3cdb6566b3063f4241360d114142fbdb07f0a310'),
    'wix': ('https://github.com/wixtoolset/wix3/releases/download/wix3141rtm/wix314-binaries.zip',
            '6ac824e1642d6f7277d0ed7ea09411a508f6116ba6fae0aa5f2c7daa2ff43d31'),
    'rcedit': ('https://github.com/electron/rcedit/releases/download/v2.0.0/rcedit-x64.exe',
               '3e7801db1a5edbec91b49a24a094aad776cb4515488ea5a4ca2289c400eade2a'),
}
SOUND_DIR = ROOT / 'soundcraft-runtime' / ('control-' + METADATA['soundcraftVersion'])
WIX = 'http://schemas.microsoft.com/wix/2006/wi'


def digest(file):
    with file.open('rb') as source:
        return hashlib.file_digest(source, 'sha256').hexdigest()


def dependency(name, offline):
    url, expected = DEPENDENCIES[name]
    dest = CACHE / Path(urlsplit(url).path).name
    if dest.is_file() and digest(dest) == expected:
        return dest
    if offline:
        raise RuntimeError('Missing verified cached dependency: ' + name)
    print('Fetching', name, flush=True)
    with NamedTemporaryFile(dir=CACHE, delete=False) as out:
        temporary = Path(out.name)
    try:
        with urlopen(Request(url, headers={'User-Agent': 'GazeDeck-build'}), timeout=120) as inp, temporary.open('wb') as out:
            shutil.copyfileobj(inp, out)
        if digest(temporary) != expected:
            raise ValueError('SHA-256 mismatch: ' + name)
        temporary.replace(dest)
    finally:
        temporary.unlink(missing_ok=True)
    return dest


def copy(source, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source, destination)


def stage_app(stage, deps):
    with ZipFile(deps['electron']) as archive:
        for item in archive.infolist():
            if item.filename == 'resources/default_app.asar':
                continue
            if item.filename.startswith('locales/') and item.filename not in ('locales/en-US.pak', 'locales/zh-CN.pak'):
                continue
            archive.extract(item, stage)
    resources = stage / 'resources'
    resources.mkdir(exist_ok=True)
    exe = stage / 'GazeDeck.exe'
    (stage / 'electron.exe').rename(exe)
    wer = stage / 'electron_wer.dll'
    if wer.exists():
        wer.rename(stage / 'GazeDeck_wer.dll')
    icon = resources / 'gazedeck.ico'
    copy(HERE / 'gazedeck.ico', icon)
    subprocess.run([deps['rcedit'], exe, '--set-icon', icon, '--set-product-version', VERSION,
                    '--set-file-version', VERSION, '--set-version-string', 'FileDescription', 'GazeDeck',
                    '--set-version-string', 'ProductName', 'GazeDeck', '--set-version-string', 'CompanyName', 'GazeDeck',
                    '--set-version-string', 'OriginalFilename', 'GazeDeck.exe'], check=True)
    for name in ('main.cjs', 'preload.cjs', 'bridge.cjs', 'soundcraft.cjs', 'package.json'):
        copy(HERE / name, resources / 'app' / name)
    with ZipFile(deps['python']) as archive:
        archive.extractall(resources / 'python')
    pth = next((resources / 'python').glob('python*._pth'))
    with pth.open('a', encoding='ascii') as file:
        file.write('\n../bridge\n')
    for name in ('serve.py', 'song_metadata.py'):
        copy(ROOT / name, resources / 'bridge' / name)
    copy(HERE / 'bridge.py', resources / 'bridge/desktop_bridge.py')
    stage_payload(resources)
    copy(ROOT / 'docs/windows-desktop.md', resources / 'Windows-Guide.md')


def stage_payload(resources):
    """Use the same assets, native runtime and demo builder for both editions."""
    web = resources / 'web'
    files = [ROOT / 'index.html', *ROOT.glob('*.css'), *(ROOT / 'src').glob('*.js'),
             ROOT / 'models/face_landmarker.task', ROOT / 'data/quick-model-default.v1.json',
             ROOT / 'vendor/mediapipe/vision_bundle.mjs', ROOT / 'vendor/mediapipe/NOTICE.md']
    for f in (ROOT / 'assets/gazemix').rglob('*'):
        if f.is_file() and (f.suffix in ('.svg', '.woff2') or f.name == 'OFL.txt'):
            files.append(f)
    for f in (ROOT / 'vendor/mediapipe/wasm').iterdir():
        if f.suffix in ('.js', '.wasm'):
            files.append(f)
    for f in files:
        copy(f, web / f.relative_to(ROOT))
    if digest(ROOT / 'models/face_landmarker.task') != '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff':
        raise ValueError('Review the new Face Landmarker model before building')
    if digest(SOUND_DIR / 'soundcraft.exe') != 'bd2cbc4589eb8d0dc5e6259f0f3a4ee536b775ad663a639386497bfdb3db2435':
        raise ValueError('Review the new SoundCraft control runtime before building')
    if digest(SOUND_DIR / 'soundcraft-cli.exe') != '7efbe963d964cb23e1ab8c3eaa4dc42ee205afcc4158cd4b7ad14a5408e695e4':
        raise ValueError('Unexpected SoundCraft CLI for the demo project')
    for name in ('soundcraft.exe', 'LICENSE-APACHE', 'LICENSE-MIT', 'NOTICE', 'ATTRIBUTION.md', 'BUILD.md',
                 'gazedeck-control.patch', 'gazedeck-eframe.patch'):
        copy(SOUND_DIR / name, resources / 'soundcraft' / name)
    copy(SOUND_DIR / 'LICENSE-APACHE', web / 'vendor/mediapipe/LICENSE-APACHE')
    build_demo(resources / 'demo', SOUND_DIR / 'soundcraft-cli.exe')


def wix_source(stage, output):
    # Stable component IDs and registry key paths support repair and major upgrades.
    ET.register_namespace('', WIX)
    def add(parent, kind, **attrs):
        return ET.SubElement(parent, '{' + WIX + '}' + kind, attrs)
    def ident(prefix, rel):
        return prefix + hashlib.sha256(rel.as_posix().encode()).hexdigest()[:24]
    tree = ET.Element('{' + WIX + '}Wix')
    fragment = add(tree, 'Fragment')
    dirs = {Path('.'): add(fragment, 'DirectoryRef', Id='INSTALLFOLDER')}
    group = add(fragment, 'ComponentGroup', Id='ApplicationFiles')
    for f in sorted(stage.rglob('*')):
        rel = f.relative_to(stage)
        if f.is_dir():
            dirs[rel] = add(dirs[rel.parent], 'Directory', Id=ident('D', rel), Name=f.name)
            continue
        component_id = ident('C', rel)
        guid = str(uuid.uuid5(uuid.UUID('0a68e481-9516-4f9c-b268-21a72a9e5c34'), rel.as_posix()))
        component = add(dirs[rel.parent], 'Component', Id=component_id, Guid=guid, Win64='yes')
        add(component, 'File', Id=ident('F', rel), Source=str(f))
        add(component, 'RegistryValue', Root='HKCU', Key=r'Software\GazeDeck\DesktopInstaller\Files',
            Name=component_id, Type='integer', Value='1', KeyPath='yes')
        add(group, 'ComponentRef', Id=component_id)
    ET.ElementTree(tree).write(output, encoding='utf-8', xml_declaration=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline', action='store_true')
    parser.add_argument('--output', type=Path, default=ROOT / 'dist')
    args = parser.parse_args()
    if os.name != 'nt' or sys.version_info < (3, 11):
        parser.error('Use 64-bit Windows and Python 3.11+ on the build computer.')
    CACHE.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        deps = dict(zip(DEPENDENCIES, pool.map(lambda n: dependency(n, args.offline), DEPENDENCIES)))
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix='GazeDeck-build-') as tmp:
        work = Path(tmp)
        stage = work / 'stage'
        stage.mkdir()
        print('Staging the desktop runtime and generating audio', flush=True)
        stage_app(stage, deps)
        files = work / 'files.wxs'
        wix_source(stage, files)
        wix = work / 'tools'
        with ZipFile(deps['wix']) as archive:
            archive.extractall(wix)
        name = 'GazeDeck-' + VERSION + '-Windows-x64.msi'
        installer = work / name
        subprocess.run([wix / 'candle.exe', '-nologo', '-arch', 'x64', '-dStage=' + str(stage),
                        '-dProductVersion=' + VERSION, HERE / 'installer.wxs', files], cwd=work, check=True)
        print('Compressing the Windows installer', flush=True)
        subprocess.run([wix / 'light.exe', '-nologo', '-ext', 'WixUIExtension', '-cultures:en-us', '-sval',
                        '-spdb', '-out', installer, 'installer.wixobj', 'files.wixobj'], cwd=work, check=True)
        with NamedTemporaryFile(dir=output, suffix='.part', delete=False) as out:
            dest = Path(out.name)
        try:
            shutil.copyfile(installer, dest)
            dest.replace(output / name)
        finally:
            dest.unlink(missing_ok=True)
        print(output / name, digest(output / name), flush=True)


if __name__ == '__main__':
    main()
