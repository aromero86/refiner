# Instalar

[English](../install.md)

Lo básico está en el [README](../../README.es.md#instalar). Aquí, el binario compilado y las dependencias opcionales.

## Binario compilado

Para usarlo desde cualquier sitio, compila un binario único (no necesita Bun ni
`node_modules` en la máquina destino) e instálalo:

```bash
bun run install-local              # compila e instala en ~/.local
bun run install-local --no-build   # instala lo que ya haya en dist/
bun run install-local --prefix /opt/refiner
bun run install-local --uninstall  # quitarlo
```

El layout es *payload + enlace*: el binario y `refiner-assets/` van juntos a
`~/.local/share/refiner/`, y `~/.local/bin/refiner` es un symlink al binario. Eso
deja 130 MB fuera del directorio que está en el PATH y sigue funcionando porque un
binario compilado de Bun resuelve `process.execPath` **a través del symlink** hasta
su ruta real, que es justo donde están los assets.

El script reemplaza el directorio de assets en vez de copiarlo encima (si no, se
anida dentro de sí mismo y arrastra ficheros del build anterior), renombra el
binario en lugar de escribir sobre él (`ETXTBSY` si lo estás ejecutando), comprueba
que el sidecar está completo antes y después de copiar, y arranca `refiner --help`
por el symlink para verificarlo. Si no tienes `~/.config/refiner/config.toml`, deja además uno
con todos los ajustes y las teclas comentados, listo para editar
([Personalizar](configuracion.md)); si ya existe no lo toca, y `--uninstall` lo deja donde
está. Nunca borra lo que no ha creado él: un `refiner`
que sea un fichero real, o un symlink a otro sitio, se reporta y se planta
(`--force` solo repunta el symlink).

Si prefieres hacerlo a mano, `bun run build` deja `dist/refiner` (~130 MB) y
`dist/refiner-assets/` (~3.7 MB).

**Copia las dos cosas.** El binario lleva dentro el renderer nativo, pero el worker
de tree-sitter no puede arrancar desde el filesystem virtual de Bun, así que la
runtime WASM y las gramáticas van en `refiner-assets/` **al lado del ejecutable**.
refiner busca ese directorio junto al binario al arrancar; si no está, funciona todo
igual **menos** el syntax highlighting (nunca falla ruidosamente, simplemente no
colorea).

Si tienes los assets en otro sitio, `OTUI_ASSET_ROOT` apuntando a ese directorio gana
sobre la detección automática.

## Dependencias opcionales

refiner funciona sin ellas, pero se integra si están:

```bash
brew install tmux        # ventana flotante para el editor y lazygit
brew install neovim      # editor por defecto si no configuras otro
brew install lazygit     # tecla `g`
```

Sin tmux ni zellij, `e` y `g` ocupan toda la pantalla mientras duran: sin
multiplexor no hay forma de darle a otro proceso un trozo del terminal.
