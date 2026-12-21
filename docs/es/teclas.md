# Teclas

[English](../keys.md)

Estas son las teclas por defecto. Todas se pueden cambiar en `config.toml`:
[Personalizar → Teclas](configuracion.md#teclas). `k` dentro de la app te enseña las
que tienes puestas, en este mismo orden.

**Paneles**

| Tecla | Acción |
|-------|--------|
| `← →` | Mover el foco entre paneles: árbol │ diff |
| `b` | Auto-ocultar el árbol mientras el diff tiene el foco |
| `[` `]` | Estrechar / ensanchar el árbol |

**Árbol de ficheros**

| Tecla | Acción |
|-------|--------|
| `↑ ↓` | Navegar (da la vuelta) |
| `enter` | Expandir o plegar una carpeta · enfocar el diff en un fichero |
| `tab` | Cambiar entre CHANGES y ALL — ALL lista todo el repo, para poder leer y comentar ficheros que nadie ha tocado |
| `space` | Stage / unstage del fichero entero |
| `p` · `⌃p` | Fuzzy finder de ficheros — términos separados por espacios, sin importar el orden |

**Diff**

| Tecla | Acción |
|-------|--------|
| `↑ ↓` | Scroll — también por las filas de las tarjetas |
| `⇧↑ ⇧↓` | Extender una selección multilínea |
| `⌃u ⌃d` | Media página arriba / abajo (también `pgup` / `pgdn`) |
| `home` / `end` | Ir a la primera / última fila (`G` también va al final) |
| `h` / `H` | Saltar al siguiente / anterior hunk — el siguiente bloque de líneas cambiadas, dando la vuelta al llegar al final |
| `space` | Stage / unstage de la línea, o de toda la selección (las tarjetas se saltan) |
| `enter` | Ir a la tarjeta del thread de esta línea, o empezar uno nuevo sobre la selección |
| `tab` | Ciclar la vista: DIFF → SPLIT → NORMAL |
| `e` | Abrir el fichero en tu editor, en la línea del cursor |

**Threads de revisión**

| Tecla | Acción |
|-------|--------|
| `enter` | Sobre una tarjeta: desplegarla o plegarla — plegada enseña la cabecera y una línea de preview |
| `r` | Sobre una tarjeta: responder — el textarea se abre justo debajo |
| `e` | Sobre una tarjeta: editar tu último comentario del thread |
| `x` | Sobre una tarjeta: resolver el thread, o reabrirlo — resuelto se pliega a una sola fila apagada |
| `D` | Sobre una tarjeta: borrar el thread entero (pide confirmación) |
| `R` | Sobre una tarjeta o en la lista: el Claude de este worktree responde ese thread ahí mismo (`/refine-resolve <id>`), arrancándolo si hace falta. Se ve "Claude answering…" hasta que contesta, y "new reply" hasta que lo miras |
| `z` | Desplegar todas las tarjetas del fichero, o plegarlas todas |
| `n` / `N` | Siguiente / anterior thread, cruzando ficheros en el orden del árbol |
| `c` | Listar todos los threads del repo, agrupados por fichero — `enter` salta a la tarjeta, `x` resuelve o reabre, `D` lo borra (pregunta antes), `R` se lo manda a Claude, `o` oculta los resueltos |
| `alt+enter` | Guardar lo que has escrito (`alt+s` y `⌃s` también valen) |
| `esc` | Cancelar la escritura |

Las teclas de tarjeta (`enter`, `r`, `e`, `x`, `D`) se resuelven **antes** que las
globales cuando el cursor está sobre una: ahí `r` es responder y no refrescar, `e` es
editar y no abrir el editor. Fuera de una tarjeta vuelven a ser las de siempre.

**Sesión**

| Tecla | Acción |
|-------|--------|
| `r` | Refrescar — re-lee git y `.refiner/comments.json` |
| `g` | Abrir lazygit |
| `ctrl+space` | Escribir en el Claude de este worktree (lo arranca si no está, retomando su última conversación); dentro, la misma tecla vuelve a los archivos — todas las demás teclas son de Claude, `ctrl+c` incluido |
| `a` | Claude en una terminal nueva, en este worktree y con su nombre — retoma su última conversación |
| `T` | Una shell en una terminal nueva, en este worktree |
| `w` | Mostrar u ocultar el panel de worktrees, a la izquierda del árbol |
| `ctrl+↑ ctrl+↓` | Worktree anterior / siguiente, desde cualquier sitio, Claude incluido |
| `W` | Menú de worktrees: `↑↓` elige, `enter` cambia a uno, `n` crea uno, `D` borra uno, `C` borra todos los mergeados limpios, `esc` cierra |
| `k` | Esta ayuda (`?` también) |
| `t` | Selector de tema — `↑↓` lo aplica de verdad sobre el diff que tienes detrás, `enter` lo deja puesto, `esc` devuelve el que había |
| `q` / `esc` | Salir — pide confirmación primero |
| `⌃c` | Salir inmediatamente, desde donde sea, sin confirmación |

Dentro de cada overlay, además:

- **Picker de ficheros** (`p`): `↑↓` o `⌃p` / `⌃n` para moverte, `enter` abre, `esc`
  cierra. Todo lo demás va al campo de texto.
- **Lista de threads** (`c`): se abre sobre el thread bajo el cursor, agrupada por
  fichero en el orden del árbol, con el badge de severidad de cada uno. `↑↓`,
  `enter` salta a la tarjeta, `x` resuelve o reabre sin salir, `D` lo borra (pregunta antes), `R` se lo manda a Claude, `o` alterna entre
  solo abiertos y todos (se recuerda durante la sesión), `esc` o `c` cierran.
- **Ayuda** (`k`): `↑↓`, `⌃u` / `⌃d`, `home`; `esc`, `k`, `?` o `q` cierran.
- **Temas** (`t`): `↑↓` previsualiza, `enter` guarda la elección, `esc`, `t` o `q`
  restauran el tema anterior.
- **Confirmaciones** (salir, borrar un thread): `y` o `enter` confirman, `n`, `esc`
  o `q` vuelven.

Los overlays son modales: se tragan cualquier otra tecla en vez de dejarla actuar
sobre lo que hay detrás.

`r`, `g`, `c`, `p`, `k`, `t`, `b`, `[`, `]`, `q` y las flechas `← →` no son de
ningún panel, así que funcionan igual desde el árbol y desde el diff. Si le das una de
ellas a algo de un panel, gana el panel.

`j`/`k` **no** navegan. Eran un alias vim no documentado y `k` hacía falta para la
ayuda; usa las flechas, `⌃u`/`⌃d`, `home`/`end` o `G`, o
[asígnalas tú](configuracion.md#teclas).
