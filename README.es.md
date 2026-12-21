# refiner

[English](README.md) · **Español**

**Un worktree por tarea, un Claude en cada uno, y tú iterando desde el terminal.**

refiner crea y prepara un worktree para cada tarea, arranca su Claude Code y te
dice cuál trabaja, cuál te necesita y cuál ha terminado. Revisas su diff, le
devuelves comentarios sobre las líneas y repites hasta que esté listo. Cuando se
mergea, lo limpia.

![refiner: cinco worktrees con su puerto, su setup y el estado de su Claude, junto al diff con threads de revisión](docs/img/es/hero.webp)

<p align="center">
  <a href="https://aromero86.github.io/refiner/es/">Web</a> ·
  <a href="#instalar">Instalar</a> ·
  <a href="docs/es/teclas.md">Teclas</a> ·
  <a href="docs/es/uso.md">Uso</a> ·
  <a href="docs/es/threads.md">Threads y agentes</a> ·
  <a href="docs/es/configuracion.md">Personalizar</a>
</p>

## El bucle

| | | |
|-|-|-|
| **Crea** | `W` `n` | La rama sale de `origin/main`, sin upstream, y entras en el worktree nuevo. |
| **Prepara** | `refiner.toml` | Instala dependencias, copia el `.env` y le da un puerto propio. |
| **Delega** | `ctrl+space` | Su Claude arranca dentro de refiner y retoma su conversación. |
| **Vigila** | `w` `ctrl+↑↓` | Cada worktree dice si su Claude trabaja, te necesita o ha terminado. |
| **Itera** | `enter` `R` | Comentas sobre la línea; Claude aplica el cambio y te contesta ahí. |
| **Integra y limpia** | `space` `C` | Stageas línea a línea; cuando se mergea, una tecla borra el worktree. |

## Qué hace

### Worktrees que se preparan solos

Lo que necesita un worktree nuevo lo dice el repo, en ficheros que se commitean:

```toml
# refiner.toml
[worktree]
setup = "bun install"             # al crear un worktree, en segundo plano
archive = "docker compose down"   # antes de borrarlo
```

```gitignore
# .worktreeinclude: ficheros ignorados por git que se copian del principal
.env
```

Cada worktree tiene además diez puertos para él solo, siempre los mismos, a partir
de `$REFINER_PORT`, que ven su setup y su Claude: `bun run dev --port
$REFINER_PORT` levanta varios a la vez sin choques. Más en
[docs/es/uso.md](docs/es/uso.md#preparar-cada-worktree).

<p align="center"><img src="docs/img/panel.webp" width="300" alt="Panel de worktrees: el puerto de cada uno, un setup en marcha, Claude trabajando y terminado, una rama mergeada"></p>

### Sabes qué hace cada agente

El panel de worktrees (`w`) enseña de cada uno su rama, su puerto, sus cambios, si
ya está mergeado y qué hace su Claude: **working**, **needs you**, **finished** o
**idle**. Lo sabe por los hooks de Claude Code, sin tocar tu configuración, y si
uno que no estás mirando te necesita o termina, te avisa. `ctrl+↑↓` salta al
worktree anterior o siguiente desde cualquier sitio, y `W` abre el menú para
crear, cambiar, borrar o limpiar los mergeados.

![Menú de worktrees](docs/img/menu-crop.webp)

### Claude dentro, uno por worktree

`ctrl+space` te pone a escribir en el Claude de este worktree (lo arranca si hace
falta y retoma su conversación); la misma tecla te devuelve a los ficheros, con el
foco donde lo tenías. Dentro, todas las teclas son de Claude menos esa y
`ctrl+↑↓`.

![Claude Code dentro de refiner](docs/img/es/claude-crop.webp)

### Itera sobre el código, no en un chat

`enter` sobre una línea (o una selección) abre un thread ahí mismo, como una
tarjeta dentro del diff. Los threads viven en `.refiner/comments.json`: tú, la
extensión **Refiner** de VSCode y cualquier agente leéis y escribís el mismo
fichero, y refiner se recarga solo cuando alguien lo toca.

`R` hace que el Claude de este worktree aplique lo que pides y conteste en el
thread. Cada thread dice dónde está: pendiente, **Claude answering…**, **new
reply** hasta que lo lees, o resuelto. Un agente nunca lo cierra: eso lo haces tú
(`x`). `/refine-review` y `/refine-resolve` hacen lo mismo con todos a la vez.

![Lista de threads con sus estados](docs/img/es/threads-crop.webp)

### Commits limpios sin salir del diff

`space` stagea la línea o la selección: refiner construye el patch y se lo pasa a
`git apply --cached`. Un cambio grande se parte en commits que se entienden. Tres
vistas (`tab`): unificada, **SPLIT** y el fichero tal cual, con syntax
highlighting y un minimapa.

![Vista SPLIT con threads](docs/img/es/split-crop.webp)

### Review de la interfaz

`refiner web <url>` abre Chrome sobre tu app con un overlay estilo Figma: `C`,
click en un elemento y dejas un thread pegado a él, con captura y el fichero del
componente. El agente lo resuelve y vuelve a fotografiarlo para comprobarlo.
[Más en docs/es/web.md](docs/es/web.md).

### Por qué en el terminal

- **Tu git y tu Claude Code:** worktrees normales y el `claude` que ya tienes, con
  tu cuenta y tu configuración. Si cierras refiner, todo sigue ahí.
- **La configuración vive en el repo:** `refiner.toml`, `.worktreeinclude` y los
  threads se commitean, así que el equipo comparte cómo se prepara un worktree.
- **Teclado, Linux y macOS:** dentro de tmux, por SSH o en tu terminal de siempre.

Cuatro temas de serie (`t` los prueba en vivo), paleta y sintaxis configurables,
[teclas que puedes cambiar](docs/es/configuracion.md#teclas), tu editor en la línea del cursor (`e`) y lazygit (`g`) en una ventana flotante.

<table>
  <tr>
    <td><img src="docs/img/es/light.webp" alt="Tema gruvbox-light"></td>
    <td><img src="docs/img/es/vesper.webp" alt="Tema vesper"></td>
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
[docs/es/instalacion.md](docs/es/instalacion.md).

## Las teclas que importan

| Tecla | |
|-------|-|
| `W` | Menú de worktrees: crear, cambiar, borrar, limpiar los mergeados |
| `ctrl+↑` `ctrl+↓` | Worktree anterior / siguiente, desde cualquier sitio |
| `ctrl+space` | Entrar y salir del Claude de este worktree |
| `w` | Panel de worktrees |
| `enter` | Abrir un thread en la línea, o desplegar la tarjeta |
| `r` · `x` · `R` | Sobre una tarjeta: responder · resolver · que Claude lo responda |
| `c` | Todos los threads del repo |
| `space` | Stage / unstage de la línea, la selección o el fichero |
| `tab` | DIFF → SPLIT → NORMAL en el diff; CHANGES ↔ ALL en el árbol |
| `p` | Buscar un fichero |
| `k` | Todas las demás |

La lista completa: [docs/es/teclas.md](docs/es/teclas.md), o `k` dentro de refiner.

## Documentación

- [Uso](docs/es/uso.md): cómo se lee la pantalla, CHANGES y ALL, worktrees, su setup y Claude.
- [Teclas](docs/es/teclas.md): todas, por panel.
- [Threads y agentes](docs/es/threads.md): el formato de `.refiner/comments.json`, las
  reglas para agentes y las skills.
- [Review en el navegador](docs/es/web.md): `refiner web`.
- [Personalizar](docs/es/configuracion.md): `config.toml`, teclas, temas, paleta y lenguajes.
- [Instalar](docs/es/instalacion.md): el binario compilado y sus assets.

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

Una tecla nueva es una acción en `src/bindings.ts`, una fila en `src/keymap.ts` (lo que
enseña `k`) y una línea en `config.example.toml` y en la página de configuración de los
dos idiomas. `test/bindings.test.ts` falla si falta alguna.

[`CLAUDE.md`](CLAUDE.md) recoge los invariantes que no se ven leyendo un fichero
suelto (espacios de índices del staging, quirks de OpenTUI, cómo se alinea el syntax
highlighting). Léelo antes de tocar `diff.ts`, `staging.ts` o `syntax.ts`.

## Licencia

MIT — ver [LICENSE](LICENSE).
