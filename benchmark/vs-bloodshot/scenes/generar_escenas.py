"""Regenerate common .esc scenes locally and verify exact SHA-256 digests."""
from __future__ import annotations
import argparse
import hashlib
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import escenas
import galeria


def parse_sums(path: Path) -> dict[str, str]:
    sums: dict[str, str] = {}
    for line in path.read_text(encoding='ascii').splitlines():
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        digest, name = line.split('  ', 1)
        sums[name] = digest
    return sums


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def build_room_file(out_dir: Path, name: str, objetos, camara=escenas.CAMARA, luz=escenas.LAMPARA) -> bytes:
    prev_dir = escenas.DIR
    escenas.DIR = out_dir
    try:
        escenas.guarda(name, objetos, camara=camara, luz=luz)
    finally:
        escenas.DIR = prev_dir
    return (out_dir / f'{name}.esc').read_bytes()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        '--out',
        type=Path,
        default=HERE,
        help='Output directory for generated .esc files (default: scenes/).',
    )
    args = parser.parse_args()
    out_dir = args.out.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    t0 = time.perf_counter()
    expected = parse_sums(HERE / 'SHA256SUMS.txt')

    # 1. Analytical pattern, static room, single-panel multi-light control, and 12 motion frames
    build_room_file(
        out_dir,
        'patron',
        [escenas.plano([0, 0, 0], 16 * escenas.X, -16 * escenas.Z, (0.5, 0.5, 0.5, 0.5, 0, 0, 1))],
        camara=(0, 1.5, 3, 0, 0, 0, 0, 1, 0, 28),
        luz=(0, 2, 0, 1, 0, 0, 0, 0, 1, 12, 12, 12),
    )
    sala_bytes = build_room_file(out_dir, 'sala', escenas.interior('sala'))
    head, rest = sala_bytes.split(b'\n', 1)
    assert head == b'9', f'Unexpected sala.esc header: {head!r}'
    (out_dir / 'sala1.esc').write_bytes(b'9 1\n' + rest)

    for i in range(12):
        build_room_file(out_dir, f'mov{i:02d}', escenas.interior(f=i))

    # 2. E10 24-light gallery
    gal_bytes, meta = galeria.assemble()
    (out_dir / 'galeria.esc').write_bytes(gal_bytes)
    (out_dir / 'galeria.json').write_bytes((json.dumps(meta, indent=2) + '\n').encode('ascii'))

    # 3. Verify every generated scene bit-for-bit against SHA256SUMS.txt
    mismatches = []
    for name, want in expected.items():
        p = out_dir / name
        got = sha256_bytes(p.read_bytes())
        if got != want:
            mismatches.append((name, want, got))

    dt = time.perf_counter() - t0
    if mismatches:
        for name, want, got in mismatches:
            print(f'MISMATCH {name}: expected {want}, got {got}', file=sys.stderr)
        raise SystemExit(1)

    print(f'OK: {len(expected)} files generated and verified bit-for-bit in {dt:.2f}s ({out_dir})')
    print(f'  galeria.esc  sha256={expected["galeria.esc"]}')
    print(f'  sala.esc     sha256={expected["sala.esc"]}')
    print(f'  sala1.esc    sha256={expected["sala1.esc"]}')


if __name__ == '__main__':
    main()
