#!/usr/bin/env python3
"""Build the offline workspace as one HTML, with an optional private seed."""
from pathlib import Path
import argparse
import base64
import json
import re

ROOT = Path(__file__).resolve().parents[1]
NAME = 'CRY7574 Hearing Aid Box Measurement Manage Software.html'


def product_version():
    """Product releases use numeric major.minor.patch, independently of data schema."""
    value = (ROOT / 'VERSION').read_text(encoding='utf-8').strip()
    if not re.fullmatch(r'(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)', value):
        raise ValueError('VERSION must contain a strict numeric SemVer release, for example 1.0.1')
    return value


def empty_workspace():
    """A public release starts with one destination library and no user records."""
    return {
        'version': 1,
        'appName': 'CRY7574 Hearing Aid Box Measurement Manage Software',
        'settings': {'decimalPlaces': 'auto', 'uiLanguage': 'en'},
        'libraries': [{
            'id': 'library-imports',
            'name': 'Measurements',
            'description': '',
            'purpose': 'measurements',
            'createdAt': 'Default collection',
        }],
        **{key: [] for key in (
            'charts', 'sources', 'tasks', 'reports', 'activity', 'groups',
            'comparisons', 'environmentMedia', 'specifications', 'scheduleCards', 'requirements', 'planItems', 'translations',
        )},
    }


def inline(code):
    return re.sub(r'</script', r'<\\/script', code, flags=re.I).replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--empty', action='store_true', help='Build without any private seed or bundled measurements.')
    parser.add_argument('--output', type=Path, help='Output HTML path (default: project-root software HTML).')
    args = parser.parse_args()
    version = product_version()
    seed_path = ROOT / 'portable/seed.json'
    if args.empty or not seed_path.is_file():
        seed = empty_workspace()
        mode = 'empty workspace'
    else:
        seed = json.loads(seed_path.read_text(encoding='utf-8'))
        mode = 'private seed snapshot'
    seed_json = json.dumps(seed, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
    html = (ROOT / 'portable/workspace.html').read_text(encoding='utf-8')
    html = html.replace('__APP_VERSION__', version)
    logo = (ROOT / 'portable/assets/crysound-logo.png').read_bytes()
    html = html.replace('__CRYSOUND_LOGO__', 'data:image/png;base64,' + base64.b64encode(logo).decode('ascii'))
    html = html.replace('<!--WORKSPACE_STYLE-->', '<style>' + '\n'.join((ROOT / 'portable' / name).read_text(encoding='utf-8') for name in ['workspace.css', 'theme.css', 'daily-tests.css']) + '</style>')
    scripts = '<script type="application/json" id="portable-seed">' + seed_json + '</script>'
    pdf_dir = ROOT / 'portable/vendor/pdfjs'
    encoded = lambda file: base64.b64encode(file.read_bytes()).decode('ascii')
    pdf_assets = {
        'version': '5.6.205',
        'main': encoded(pdf_dir / 'pdf.min.mjs'),
        'worker': encoded(pdf_dir / 'pdf.worker.min.mjs'),
        'licenses': {file.relative_to(pdf_dir).as_posix(): file.read_text(encoding='utf-8')
                     for file in sorted(pdf_dir.rglob('*')) if file.is_file()
                     and (file.name.startswith('LICENSE') or file.name == 'SOURCE.md')},
        'files': {file.relative_to(pdf_dir).as_posix(): encoded(file)
                  for folder in ['cmaps', 'standard_fonts']
                  for file in sorted((pdf_dir / folder).iterdir()) if file.is_file()
                  and file.suffix in ['.bcmap', '.pfb', '.ttf']},
    }
    scripts += '<script type="application/json" id="document-index-assets">' + json.dumps(pdf_assets, separators=(',', ':')).replace('<', '\\u003c') + '</script>'

    for name in ['theme.js', 'display.js', 'appearance.js', 'limits.js', 'document-index.js', 'runtime.js', 'axis-ticks.js', 'axis-inputs.js', 'plot.js', 'workspace-tools.js', 'workspace-exports.js', 'comparisons.js', 'environment-media.js', 'specifications.js', 'requirements.js', 'overall-plan.js', 'i18n.js', 'bilingual.js', 'daily-report.js', 'daily-tests.js', 'workspace.js', 'mcp-bridge.js']:
        code = (ROOT / 'portable' / name).read_text(encoding='utf-8')
        if name == 'runtime.js':
            code = code.replace('/*DAILY_STORE*/', '\n'.join(
                (ROOT / 'portable' / part).read_text(encoding='utf-8')
                for part in ('daily-store.js', 'daily-table.js')))
        scripts += '<script>' + inline(code) + '</script>'
    html = html.replace('<!--WORKSPACE_SCRIPTS-->', scripts)
    output = args.output.expanduser() if args.output else ROOT / NAME
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(html.encode('utf-8'))
    print(output.resolve())
    print(f'{output.stat().st_size:,} bytes; V{version}; {mode}; standalone offline workspace')


if __name__ == '__main__':
    main()
