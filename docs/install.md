# Install

[Español](es/instalacion.md)

The basics are in the [README](../README.md#install). This page covers the compiled binary and the optional dependencies.

## Compiled binary

To use it from anywhere, compile a single binary (the target machine needs neither Bun nor
`node_modules`) and install it:

```bash
bun run install-local              # compile and install into ~/.local
bun run install-local --no-build   # install whatever is already in dist/
bun run install-local --prefix /opt/refiner
bun run install-local --uninstall  # remove it
```

The layout is *payload + link*: the binary and `refiner-assets/` go together into
`~/.local/share/refiner/`, and `~/.local/bin/refiner` is a symlink to the binary. That
keeps 130 MB out of the directory on your PATH, and it still works because a
compiled Bun binary resolves `process.execPath` **through the symlink** to
its real path, which is exactly where the assets are.

The script replaces the assets directory instead of copying over it (otherwise it
nests inside itself and drags along files from the previous build), renames the
binary instead of writing over it (`ETXTBSY` if you are running it), checks
that the sidecar is complete before and after copying, and runs `refiner --help`
through the symlink to verify it. If you have no `~/.config/refiner/config.toml`, it also
leaves one with every setting and key commented out, ready to edit
([Customize](configuration.md)); one that exists is never touched, and `--uninstall`
leaves it in place. It never deletes what it did not create: a `refiner`
that is a real file, or a symlink pointing somewhere else, is reported and the script stops
(`--force` only repoints the symlink).

If you prefer to do it by hand, `bun run build` leaves `dist/refiner` (~130 MB) and
`dist/refiner-assets/` (~3.7 MB).

**Copy both.** The binary embeds the native renderer, but the tree-sitter
worker cannot start from Bun's virtual filesystem, so the WASM
runtime and the grammars go in `refiner-assets/` **next to the executable**.
refiner looks for that directory beside the binary at startup; if it is missing, everything
works the same **except** syntax highlighting (it never fails loudly, it simply does not
color).

If your assets live somewhere else, pointing `OTUI_ASSET_ROOT` at that directory wins
over automatic detection.

## Optional dependencies

refiner works without them, but integrates with them if they are present:

```bash
brew install tmux        # floating window for the editor and lazygit
brew install neovim      # default editor if you do not configure another
brew install lazygit     # `g` key
```

Without tmux or zellij, `e` and `g` take the whole screen while they run: without a
multiplexer there is no way to give another process a piece of the terminal.
