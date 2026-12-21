# Uso

[English](../usage.md)

Cómo se lee la pantalla y qué hace cada modo.

## La pantalla

![refiner con el panel de worktrees, el árbol y el diff con threads](../img/es/hero.webp)

Cabecera: repo · modo · **CHANGES/ALL** · **DIFF/SPLIT/NORMAL** … contadores y el
recordatorio de `k`. Sin barra de atajos fija: el keymap completo vive detrás de `k`
(o `?`) y así el diff se queda esa fila. La posición (`L 114 · 114/540` en el diff) va en la
fila del título de cada panel, a la derecha, donde no cuesta filas.

En el árbol, `●` marca los ficheros con threads y la última columna es el badge de
estado de git (`M`, `A`, `D`, `R`, `C`, `?`…); las carpetas llevan un glifo de Nerd
Font configurable, siempre en el color de acento. El
**nombre** de la carpeta, en cambio, se colorea por lo que queda pendiente debajo:
acento mientras algo de su subárbol esté sin stagear, el azul de *staged* cuando
todo lo que cambió ya está en el índice, y como un fichero cualquiera si ahí abajo
no ha cambiado nada.

El árbol sigue al fichero abierto: cambiar de modo (`tab`), elegir un fichero en el
buscador (`⌃p`) o saltar a un thread abren las carpetas que hagan falta y dejan el
cursor encima. Si el otro modo no lista ese fichero — un fichero sin cambios al
volver a CHANGES — la selección se suelta y el árbol se queda como estaba.

En el diff, las dos columnas de números son la línea antigua y la nueva — un `+` o un `-` ocupa la que falta — y la columna
de la derecha del todo es el minimapa.

## Lanzarlo

Lánzalo dentro de cualquier repo git:

```
refiner — git code-review TUI

usage:
  refiner              review uncommitted changes (working tree + index)
  refiner <branch>     review the current branch against <branch>...HEAD

keys:
  press k inside refiner for the full keymap

config:
  ~/.config/refiner/config.toml
  (optional — set your editor there, e.g. editor = "nvim")

state:
  ~/.config/refiner/state.json
```

En modo review (`refiner main`) el staging está desactivado: `space` no hace nada,
porque no estás mirando el working tree sino el diff de la rama contra su
merge-base. Los threads funcionan igual en los dos modos.

### CHANGES y ALL

El árbol arranca en **ALL**: lista *todo* el repo. `tab` (con el foco en el árbol) lo
cambia a **CHANGES**, solo los ficheros que difieren.

ALL es `git ls-files --cached --others --exclude-standard`: tracked + untracked menos
lo que excluya `.gitignore`, así que no verás `node_modules/` ni build output. Es el
modo por defecto porque el árbol nunca queda vacío — en un repo sin cambios, CHANGES
no lista nada.

Para qué: para anclar un thread en un fichero que **nadie ha tocado** ("esto habría
que migrarlo", "aquí falta un test"). Un fichero sin cambios se muestra como un diff
hecho solo de líneas de contexto, y la vista degrada a **NORMAL** aunque tuvieras
DIFF o SPLIT seleccionado — las otras dos enseñarían el mismo texto dos veces. En
cuanto vuelves a un fichero con diff real, recupera la vista que tenías.

Detalles de ALL: al entrar la primera vez pliega todas las carpetas menos las que
llevan al fichero seleccionado (un repo de cientos de ficheros es ilegible del todo
abierto), los ficheros gigantes y los binarios se sustituyen por una línea de aviso,
y `space` no hace nada sobre un fichero sin cambios. Al volver a CHANGES, si el
fichero que estabas viendo no tiene cambios, el panel derecho se vacía.

## Worktrees y Claude

`w` muestra u oculta el panel de worktrees: una columna fija a la izquierda del
árbol con el principal y cada uno de `git worktree list`. Solo informa, nunca
coge el foco. `ctrl+↑`/`ctrl+↓` cambian refiner entero al worktree anterior o
siguiente, desde cualquier sitio (también desde Claude) y aunque el panel esté
oculto. `W` abre un modal con los worktrees: `↑↓` elige, `enter` cambia a ese
worktree, `n` crea uno, `D` borra uno, `C` limpia los mergeados y `esc` lo
cierra. Funciona también con el panel oculto. Cada worktree tiene su
propio índice y su propio `.refiner/comments.json`, así que lo que has stageado
en uno sigue ahí cuando vuelves, y los threads que deja un agente trabajando en su
worktree se ven al entrar en él. La cabecera dice dónde estás (`app ⎇ feat-x`) y
el panel lo marca con `●`.

Cada worktree ocupa unas líneas: su rama, lo que git sabe de él (`±N changes`
sin commitear o `clean`, `✓ merged`, `…` mientras git responde) y, si tiene
Claude, qué está haciendo. "Merged" se mide contra la rama por defecto del remoto (`origin/HEAD`, o
si no `main`/`master`) y reconoce los tres tipos de merge de un PR: merge commit,
rebase y squash. refiner no hace `fetch` por su cuenta; la cabecera de la lista
dice cuándo fue el último.

Claude también vive dentro de refiner, uno por worktree. `ctrl+space` te pone a
escribir en el Claude de este worktree (lo arranca si no está), que ocupa el
sitio del árbol y el diff; la misma tecla dentro te devuelve a los archivos, con
el foco donde lo tenías. Dentro, todas las teclas son de Claude (`ctrl+c`
incluido) menos `ctrl+space` y `ctrl+↑↓`. Cada worktree se abre como lo dejaste:
en su Claude o en sus archivos. Claude sigue vivo al cambiar de worktree y se
cierra con refiner.

El panel dice qué hace el Claude de cada worktree: un spinner con `working`, `● needs you`
(un permiso o una pregunta), `✓ finished` (hasta que entras a verlo) o `· idle`.
Lo sabe por unos hooks de Claude Code que refiner le pasa con `--settings`, sin
tocar tu configuración. Si uno que no estás mirando te necesita o termina, avisa
también con `notify-send`.

Con `a`, en cambio, Claude se abre en una ventana de terminal
nueva, en su carpeta, con `claude -n <worktree>`. Si ese worktree ya tiene una
conversación guardada, añade `-c` para retomarla; así cada worktree tiene la suya.
La ventana es independiente: cerrar refiner o cambiar de worktree no la cierra. La terminal sale de `$TERMINAL` (o `terminal` en `config.toml`).
`T` abre una ventana igual con tu shell (`shell` en `config.toml`).

Para crear uno: `n` en el menú de `W` pide el nombre de la rama y lo crea al lado
del repo principal (`../<repo>-<rama>`, fuera de él para que lo que haga un agente
ahí no refresque la vista del principal), y refiner entra en él. Si la rama no
existe, sale de la rama base (`origin/main`…) sin upstream, para que un `git pull`
no te traiga main; si existe, se hace checkout de ella. `worktree_dir`
en `config.toml` cambia la carpeta donde se crean.

### Preparar cada worktree

Un worktree recién creado no tiene dependencias, ni `.env`, ni un puerto libre.
Lo que necesita lo dice el repo, en dos ficheros que se commitean, así que todo el
equipo tiene los mismos worktrees:

```toml
# refiner.toml
[worktree]
setup = "bun install && cp .env.example .env.local"   # al crear un worktree
archive = "docker compose down"                       # antes de borrarlo
```

```gitignore
# .worktreeinclude — ficheros ignorados por git que se copian del principal
.env
.env.local
```

- **`setup`** se ejecuta con `sh` en el worktree nuevo, en segundo plano: entras en
  él enseguida y su tarjeta dice `setting up…` mientras dura, y `✗ setup failed`
  con el código de salida si falla.
- **`archive`** se ejecuta antes de borrar un worktree (`D` o `C`). Si falla, el
  worktree se queda.
- **`.worktreeinclude`** usa la sintaxis de `.gitignore` y solo copia lo que git
  ignora. Lo que el worktree nuevo ya tenga no se pisa. Es el mismo fichero que
  leen Claude Code y Conductor.
- **Un puerto por worktree.** Con `[worktree]` en `refiner.toml`, cada worktree
  tiene un bloque de 10 puertos para él solo, a partir de `REFINER_PORT` (desde
  41000; `REFINER_PORT_BASE` cambia el inicio). Se ve en su tarjeta (`:41010`) y
  no cambia entre sesiones: `bun run dev --port $REFINER_PORT` levanta varios
  worktrees a la vez sin choques.

El setup, el archive, el Claude de cada worktree y las ventanas de `a` y `T` reciben
`REFINER_PORT`, `REFINER_WORKTREE_PATH`, `REFINER_WORKTREE_NAME` y
`REFINER_ROOT_PATH` (el worktree principal). Lo que imprimen el setup y el archive
queda en `.git/refiner/logs/<worktree>.log`, y los puertos asignados en
`.git/refiner/ports.json`.

Para limpiar: en el menú de `W`, `D` borra el worktree del cursor y `C` todos los mergeados que estén
limpios. La rama se borra con ellos solo si está mergeada. Nunca se fuerza: un
worktree con cambios sin commitear no se toca. Y como `.refiner/` suele estar
ignorado por git (y git borra lo ignorado sin preguntar), la confirmación avisa si
hay threads abiertos; `C` se salta esos worktrees.
