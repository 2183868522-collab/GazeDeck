"""Package the desktop payload for a browser with a local Windows bridge."""
import argparse
from pathlib import Path
import sys
from tempfile import TemporaryDirectory, NamedTemporaryFile
from zipfile import ZipFile, ZIP_DEFLATED

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'windows'))
from build import CACHE, ROOT, SOUND_DIR, VERSION, copy, dependency, digest, stage_payload


def package(output, offline):
    CACHE.mkdir(parents=True, exist_ok=True)
    output.mkdir(parents=True, exist_ok=True)
    name = 'GazeDeck-' + VERSION + '-Web-Windows-x64'
    runtime = dependency('python', offline)
    with TemporaryDirectory(prefix='GazeDeck-web-') as scratch:
        base = Path(scratch) / name
        stage_payload(base)
        (base / 'web').rename(base / 'public')
        with ZipFile(runtime) as archive:
            archive.extractall(base / 'python')
        for file in ('serve.py', 'song_metadata.py'):
            copy(ROOT / file, base / file)
        for file in ('Start-GazeDeck-Web.cmd', 'launch_web.py', 'README.txt'):
            copy(HERE / file, base / file)
        copy(SOUND_DIR / 'soundcraft-cli.exe', base / 'tools/soundcraft-cli.exe')
        copy(HERE / 'web-local.js', base / 'public/web-local.js')
        page = base / 'public/index.html'
        html = page.read_text(encoding='utf-8')
        entry = '<script type="module" src="src/app.js">'
        if html.count(entry) != 1:
            raise ValueError('Expected one GazeDeck entry module')
        page.write_text(html.replace(entry, '<script src="web-local.js"></script>\n  ' + entry),
                        encoding='utf-8', newline='\n')
        dest = output / (name + '.zip')
        with NamedTemporaryFile(dir=output, suffix='.part', delete=False) as temp:
            partial = Path(temp.name)
        try:
            with ZipFile(partial, 'w', ZIP_DEFLATED, compresslevel=6) as archive:
                for file in sorted(base.rglob('*')):
                    if file.is_file():
                        archive.write(file, file.relative_to(base.parent))
            partial.replace(dest)
        finally:
            partial.unlink(missing_ok=True)
        print(dest, digest(dest))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline', action='store_true')
    parser.add_argument('--output', type=Path, default=ROOT / 'dist')
    args = parser.parse_args()
    package(args.output.resolve(), args.offline)
