# refiner

**Revisión de código para git en el terminal, hecha para trabajar con agentes.**
Stageas línea a línea, dejas threads anclados al código, Claude los responde, y tú
decides qué entra. Con Claude Code dentro, uno por worktree.

![refiner: panel de worktrees con el estado de cada Claude, árbol de cambios y el diff con threads de revisión](docs/img/hero.webp)

<p align="center">
  <a href="https://aromero86.github.io/refiner/">Web</a> ·
  <a href="#instalar">Instalar</a> ·
  <a href="docs/teclas.md">Teclas</a> ·
  <a href="docs/uso.md">Uso</a> ·
  <a href="docs/threads.md">Threads y agentes</a> ·
  <a href="docs/configuracion.md">Personalizar</a>
</p>

## Por qué

Cuando el código lo escribe un agente, tu trabajo pasa a ser revisarlo. Para eso
hacen falta dos cosas que no suelen ir juntas:

- **Partir un cambio en commits limpios sin salir del diff:** staging línea a línea,
  con `space`.
- **Hablar con quien lo escribió, sobre la línea en cuestión:** threads de revisión
  que viven en `.refiner/comments.json`, dentro del repo, y que tú, la extensión
  **Refiner** de VSCode y cualquier agente leéis y escribís a la vez.

refiner junta las dos en una TUI rápida y con Claude Code al lado.

## Qué hace

### Revisa y stagea línea a línea

Tres vistas del mismo cambio (`tab`): unificada, **SPLIT** y el fichero tal como
queda. El código conserva su syntax highlighting sobre los fondos de
añadido/borrado. `space` stagea la línea o la selección; `h` salta al siguiente
hunk, y el minimapa de la derecha dice dónde está cada cosa.

![Vista SPLIT con dos threads entre las líneas](docs/img/split-crop.webp)

### Threads que un agente responde

`enter` sobre una línea (o una selección) abre un thread ahí mismo, como una
tarjeta dentro del diff. `/refine-review` deja los suyos; `/refine-resolve` aplica
lo que pides y contesta en cada uno. Nunca los resuelve: cerrar es cosa tuya (`x`).

Cada thread dice dónde está: pendiente, **Claude answering…**, **new reply**
hasta que lo lees, o resuelto. Con `R`, el Claude de este worktree responde ese
thread sin que salgas de refiner. `c` los lista todos, y refiner se recarga solo
cuando el agente escribe.

![Lista de threads con sus estados: Claude answering, new reply, resuelto](docs/img/threads-crop.webp)

### Claude dentro, uno por worktree

`ctrl+space` te pone a escribir en el Claude de este worktree (lo arranca si hace
falta y retoma su conversación); la misma tecla te devuelve a los ficheros.
`ctrl+↑↓` cambia de worktree desde cualquier sitio, Claude incluido, y cada uno se
abre como lo dejaste.

![Claude Code dentro de refiner](docs/img/claude-crop.webp)

El panel de worktrees (`w`) enseña, para cada uno, su rama, sus cambios, si ya
está mergeado y qué hace su Claude: **working**, **needs you**, **finished** o
**idle**. Si uno que no estás mirando te necesita o termina, te avisa. `W` abre el
menú para crear, cambiar, borrar o limpiar los mergeados.

![Menú de worktrees](docs/img/menu-crop.webp)

### Review de la interfaz

`refiner web <url>` abre Chrome sobre tu app con un overlay estilo Figma: `C`,
click en un elemento y dejas un thread pegado a él, con captura y el fichero del
componente. El agente lo resuelve y vuelve a fotografiarlo para comprobarlo.
[Más en docs/web.md](docs/web.md).

### A tu gusto

Cuatro temas de serie (`t` los prueba en vivo sobre tu diff), paleta y sintaxis
configurables, tu editor en la línea del cursor (`e`) y lazygit (`g`) en una
ventana flotante si usas tmux o zellij.

<table>
  <tr>
    <td><img src="docs/img/light.webp" alt="Tema gruvbox-light"></td>
    <td><img src="docs/img/vesper.webp" alt="Tema vesper"></td>
  </tr>
</table>

## Instalar

Requiere [Bun](https://bun.sh) 1.3+ y git.

```bash
git clone https://github.com/aromero86/refiner
cd refiner
bun install
bun run install-local    # compila un binario y lo deja en ~/.local/bin/refiner
bun run install-skills   # /refine-review, /refine-resolve y /refine-web en Claude Code
```

Luego, dentro de cualquier repo git:

```bash
refiner          # cambios sin commitear (working tree + índice)
refiner main     # la rama actual contra main...HEAD
```

Sin compilar: `bun run src/index.ts`. El binario, sus assets y las dependencias
opcionales (tmux, lazygit, tu editor) están en
[docs/instalacion.md](docs/instalacion.md).

## Las teclas que importan

| Tecla | |
|-------|-|
| `space` | Stage / unstage de la línea, la selección o el fichero |
| `enter` | Abrir un thread en la línea, o desplegar la tarjeta |
| `r` · `x` · `R` | Sobre una tarjeta: responder · resolver · que Claude lo responda |
| `c` | Todos los threads del repo |
| `ctrl+space` | Entrar y salir del Claude de este worktree |
| `ctrl+↑` `ctrl+↓` | Worktree anterior / siguiente, desde cualquier sitio |
| `w` · `W` | Panel de worktrees · menú de worktrees |
| `tab` | DIFF → SPLIT → NORMAL en el diff; CHANGES ↔ ALL en el árbol |
| `p` | Buscar un fichero |
| `k` | Todas las demás |

La lista completa: [docs/teclas.md](docs/teclas.md), o `k` dentro de refiner.

## Documentación

- [Uso](docs/uso.md): cómo se lee la pantalla, CHANGES y ALL, worktrees y Claude.
- [Teclas](docs/teclas.md): todas, por panel.
- [Threads y agentes](docs/threads.md): el formato de `.refiner/comments.json`, las
  reglas para agentes y las skills.
- [Review en el navegador](docs/web.md): `refiner web`.
- [Personalizar](docs/configuracion.md): `config.toml`, temas, paleta y lenguajes.
- [Instalar](docs/instalacion.md): el binario compilado y sus assets.

Stack: Bun + [OpenTUI](https://opentui.com) (núcleo nativo en Zig). Port de
[eleview](https://github.com/ngromero86/eleview) (Go + bubbletea), por
[Angel Romero](https://github.com/ngromero86) con Claude Code.

## Desarrollo

```bash
bun test           # tests unitarios + integración contra git real
bun run typecheck  # tsc --noEmit
bun run build      # dist/refiner + dist/refiner-assets/
bun run install-local  # lo anterior + instalarlo en ~/.local
bun start          # = bun run src/index.ts
```

El motor de diff (`src/diff.ts`) está cubierto por fixtures generados con la
implementación Go original: `bun test` comprueba que `buildPartialPatch` produce el
**mismo patch byte a byte** sobre un corpus de 14 diffs reales × 8 estrategias de
selección, incluyendo ficheros sin newline final. Además
`test/staging.integration.test.ts` monta repos git de verdad y verifica que
`git apply --cached` acepta cada patch y que el índice queda exacto. Si tocas
`src/diff.ts`, esos tests son el contrato.

Si añades una tecla en `src/dispatch.ts`, añádela también a `src/keymap.ts`: ese
fichero es lo único que alimenta el overlay de `k`, así que una tecla que no esté ahí
es una tecla que nadie va a descubrir.

[`CLAUDE.md`](CLAUDE.md) recoge los invariantes que no se ven leyendo un fichero
suelto (espacios de índices del staging, quirks de OpenTUI, cómo se alinea el syntax
highlighting). Léelo antes de tocar `diff.ts`, `staging.ts` o `syntax.ts`.

## Licencia

MIT — ver [LICENSE](LICENSE).
