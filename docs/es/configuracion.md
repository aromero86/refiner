# Personalizar

[English](../configuration.md)

La configuración vive en `~/.config/refiner/config.toml` (o
`$XDG_CONFIG_HOME/refiner/config.toml`). `bun run install-local`
deja ahí uno con todo comentado, salvo que ya tengas el tuyo, que no toca nunca. refiner
solo lo lee, al arrancar. Sin él usa los defaults
(Gruvbox Dark, y `$VISUAL` / `$EDITOR` / `nvim` como editor), y los campos ausentes
también caen a default, así que puedes poner solo lo que quieras cambiar.

En el repo tienes [`config.example.toml`](../../config.example.toml) con **todas** las
claves comentadas y sus valores por defecto. Para copiarlo a mano:

```bash
mkdir -p ~/.config/refiner
cp -n config.example.toml ~/.config/refiner/config.toml
```

`refiner --help` te imprime la ruta exacta que está usando.

Este fichero es **tuyo**: tus teclas, tu tema y tu editor, en todos los repos. Lo que
necesita un **proyecto** (cómo se preparan sus worktrees) va en el `refiner.toml` que se
commitea en ese repo, y está en [Uso](uso.md). No se mezclan: un repo no puede cambiar tus
teclas.

## Referencia

**Editor y ventanas flotantes**

| Clave | Default | Qué hace |
|-------|---------|----------|
| `editor` | `$VISUAL` → `$EDITOR` → `nvim` | Lo que abre `e`. Se parte por espacios: `editor = "code -w"` funciona. |
| `editor_line` | deducido del binario | Cómo se le pasa la línea: `"plus"` (`nvim +42 fichero`), `"suffix"` (`hx fichero:42`) o `"none"`. Se deduce del nombre del ejecutable — `vi`/`vim`/`nvim`/`emacs`/`emacsclient`/`nano`/`pico`/`micro`/`joe`/`kak` → `plus`; `druk`/`hx`/`helix`/`subl`/`zed`/`code`/`codium`/`cursor` → `suffix`; lo desconocido → `plus`. |
| `popup_width` | `90` | Ancho de la ventana flotante de `e` y `g`, en % del terminal. Se recorta a 20..100. |
| `popup_height` | `90` | Alto, igual. |

Solo tmux y zellij respetan `popup_*`: sin multiplexor el proceso hijo se queda la
pantalla entera y no hay nada que dimensionar.

**Terminal y worktrees**

| Clave | Default | Qué hace |
|-------|---------|----------|
| `terminal` | `$TERMINAL` → `xdg-terminal-exec` | La terminal que `a` (Claude) y `T` (una shell) abren en una ventana nueva. Se parte por espacios. |
| `shell` | `$SHELL` → `sh` | Lo que ejecuta `T` en ella. Se parte por espacios. |
| `worktree_dir` | `".."` | La carpeta donde `n` crea los worktrees, cada uno con nombre `<repo>-<rama>`. Relativa al worktree principal, absoluta o con `~`; si no existe, se crea. Si la pones dentro del repo (`".worktrees"`), añádela a `.gitignore`, o cada cambio ahí refrescará la vista del principal. |

**Tema**

| Clave | Default | Qué hace |
|-------|---------|----------|
| `theme` | `"gruvbox-dark"` | Paleta base: `"gruvbox-dark"`, `"gruvbox-dark-hard"`, `"gruvbox-light"` o `"vesper"`. Un nombre que no existe se ignora y arranca con el default. Lo que elijas con `t` manda sobre esta clave |

**Paleta** — se aplica encima del tema; los nombres describen el ROL, no el color
(los defaults de la tabla son los de `gruvbox-dark`):

| Clave | Default | Dónde se ve |
|-------|---------|-------------|
| `primary` | `#fe8019` | Nombre del repo en el header, borde del header, borde de los modales, badge `?` (untracked) |
| `accent` | `#fabd2f` | Teclas resaltadas en header y overlays, badge `M`, directorios del árbol, marcador `▶` |
| `focus` | `#8ec07c` | Borde del panel enfocado, labels de modo del header, badge `R`/`C` |
| `muted` | `#7c6f64` | Gutter de números, borde del panel inactivo |
| `foreground` | `#ebdbb2` | Texto por defecto: contexto del diff, cuerpos de comentario, tinte del thumb del minimapa |
| `add_bg` | `#32361a` | Fondo de las líneas añadidas |
| `del_bg` | `#402120` | Fondo de las líneas borradas |
| `add_fg` | `#b8bb26` | Signo `+`, badge `A` |
| `del_fg` | `#fb4934` | Signo `-`, badge `D`, banner de error, el `lost — was L…` de una tarjeta |
| `staged_bg` | `#23303d` | Fondo de las líneas que ya están en el índice |
| `staged_fg` | `#83a598` | Primer plano de esas líneas, y su banda en el minimapa |
| `thread` | `#4c2b3d` | **Fondo** del gutter en las líneas comentadas, y la banda del minimapa. Tiene que dejar leer texto encima |
| `thread_label` | `#fbf1c7` | Los números de línea dibujados sobre ese fondo |
| `thread_marker` | `#d3869b` | El `●` junto a los ficheros con threads en el árbol y la barra `┃` de las tarjetas. Es un **primer plano**: por eso es una clave distinta de `thread`, que es un fondo oscuro |
| `tree_guide` | `#665c54` | Las líneas `├ └ │` que dibujan la estructura del árbol |
| `cursor_bg` | `#3c3836` | Fila bajo el cursor |
| `background` | `#1c2021` | Lienzo de los paneles y fondo de los modales. Los overlays tienen que ser opacos o el diff se transparenta a través de su texto |

Los fondos de add/del son suaves a propósito: el syntax highlighting pinta encima, y
un fondo saturado taparía los colores de token.

**Sintaxis**

| Clave | Default | Qué hace |
|-------|---------|----------|
| `syntax_highlight` | `true` | `false` vuelve al add/del en verde/rojo plano, sin colores de token |
| `[syntax]` | Gruvbox | Tabla `grupo de captura → color` |

La tabla `[syntax]` se **mezcla** sobre los defaults, así que recolorear un grupo no
borra el resto. La búsqueda cae por puntos: `keyword.function` usa `keyword` si no
tiene entrada propia, igual que en los editores — recolorear una cosa son dos líneas,
no una tabla entera. Los grupos que trae por defecto son `keyword`, `conditional`,
`repeat`, `label`, `exception`, `function`, `string`, `character`, `literal`,
`number`, `boolean`, `float`, `constant`, `type`, `constructor`, `attribute`,
`annotation`, `title`, `variable`, `property`, `parameter`, `field`, `namespace`,
`module`, `operator`, `text`, `emphasis`, `tag`, `include`, `preproc`, `reference`,
`uri`, `punctuation` y `comment`.

**Iconos**

| Clave | Default | Qué hace |
|-------|---------|----------|
| `[icons] folder_open` | `` — U+F07C, nf-fa-folder_open | Glifo de carpeta abierta en el árbol |
| `[icons] folder_closed` | `` — U+F07B, nf-fa-folder | Glifo de carpeta cerrada |

Vale cualquier string, emoji incluido: el ancho se mide en celdas y se rellena, así
que un emoji de 2 celdas no descuadra los nombres.

## Teclas

Se pueden cambiar todas: una sección por sitio donde se escucha y una línea por acción.
El valor es una tecla o una lista de teclas:

```toml
[keys.global]
refresh = "f5"
serie   = []                    # sin tecla

[keys.diff]
down = ["down", "j"]
up   = ["up", "k"]
```

- **Nombrar una acción reemplaza sus teclas.** Si quieres conservar las de siempre,
  déjalas en la lista. La primera es la que enseña la interfaz.
- **Cómo se escribe una tecla:** el carácter tal cual (`"g"`, `"G"`, `"?"`, `"["`) o un
  nombre: `up`, `down`, `left`, `right`, `home`, `end`, `pgup`, `pgdown`, `enter`,
  `esc`, `tab`, `space`, `backspace`, `delete`, `insert`, `f1` a `f12`. Los
  modificadores van delante: `ctrl+p`, `alt+enter`, `shift+up`.
- **Gana el sitio más concreto:** una tarjeta antes que el diff, y el diff o el árbol
  antes que `[keys.global]`. En el ejemplo, `k` sube en el diff y sigue abriendo la ayuda
  desde el árbol; `?` la abre desde los dos, así que es la que enseña la cabecera.
- **Dentro de una sección gana tu tecla:** la acción que la tenía de serie la pierde. Si
  con eso una acción se queda sin tecla, refiner te lo dice.
- **Donde se escribe** (`compose`, `finder`, `worktree_name`, `claude`) no vale un
  carácter suelto: tiene que llevar `ctrl` o `alt`, o ser una tecla con nombre.
- **Dos cosas son fijas:** `ctrl+c` siempre sale (dentro de Claude es de Claude), y lo que
  cierra una caja no puede quedarse sin tecla.

Una línea que refiner no pueda usar se ignora sin afectar a las demás. Lo dice por stderr
y arriba del todo en la ayuda (`k`), que enseña siempre las teclas que tienes de verdad.
Los cambios valen la próxima vez que abras refiner.

Hay combinaciones que no pasan de la terminal: muchas mandan `ctrl+i` como `tab`,
`ctrl+m` como `enter` y `ctrl+[` como `esc`, y no distinguen `ctrl+shift+p` de
`ctrl+p`. tmux, zellij y el gestor de ventanas también se quedan algunas.

Estos son los defaults. Lo que hace cada acción, en detalle, está en
[Teclas](teclas.md). El overlay de navegador de `refiner web` tiene sus propias teclas,
que no se pueden cambiar.

**`[keys.global]`**: en cualquier sitio fuera de un overlay o de Claude

| Acción | Default | Qué hace |
|---|---|---|
| `help` | `k` `?` | La ayuda de teclas |
| `quit` | `q` `esc` | Salir, preguntando antes |
| `refresh` | `r` | Releer git y los threads |
| `focus_left` | `left` | Foco al árbol |
| `focus_right` | `right` | Foco al diff |
| `toggle_tree` | `b` | Esconder el árbol mientras el diff tiene el foco |
| `narrow_tree` | `[` | Estrechar el árbol |
| `widen_tree` | `]` | Ensanchar el árbol |
| `find_file` | `p` `ctrl+p` | Buscador de ficheros |
| `threads` | `c` | Lista de threads |
| `next_thread` | `n` | Thread siguiente |
| `prev_thread` | `N` | Thread anterior |
| `toggle_cards` | `z` | Abrir o plegar todas las tarjetas del fichero |
| `worktree_panel` | `w` | Mostrar u ocultar el panel de worktrees |
| `worktree_menu` | `W` | Menú de worktrees |
| `prev_worktree` | `ctrl+up` | Worktree anterior |
| `next_worktree` | `ctrl+down` | Worktree siguiente |
| `claude` | `ctrl+space` | Entrar en el Claude de este worktree |
| `claude_window` | `a` | Claude en una terminal nueva |
| `shell_window` | `T` | Una shell en una terminal nueva |
| `lazygit` | `g` | Abrir lazygit |
| `serie` | `s` | Abrir serie |
| `themes` | `t` | Selector de temas |

**`[keys.tree]`**: el árbol de ficheros

| Acción | Default | Qué hace |
|---|---|---|
| `up` | `up` | Subir |
| `down` | `down` | Bajar |
| `open` | `enter` | Abrir una carpeta, o ir al diff |
| `stage` | `space` | Stage / unstage del fichero entero |
| `toggle_mode` | `tab` | CHANGES ↔ ALL |

**`[keys.diff]`**: el diff

| Acción | Default | Qué hace |
|---|---|---|
| `up` | `up` | Subir |
| `down` | `down` | Bajar |
| `select_up` | `shift+up` | Extender la selección hacia arriba |
| `select_down` | `shift+down` | Extender la selección hacia abajo |
| `page_up` | `pgup` `ctrl+u` | Media página arriba |
| `page_down` | `pgdown` `ctrl+d` | Media página abajo |
| `top` | `home` | Primera fila |
| `bottom` | `end` `G` | Última fila |
| `next_hunk` | `h` | Hunk siguiente |
| `prev_hunk` | `H` | Hunk anterior |
| `stage` | `space` | Stage / unstage de la línea o la selección |
| `thread` | `enter` | Abrir o empezar un thread |
| `cycle_view` | `tab` | DIFF → SPLIT → NORMAL |
| `editor` | `e` | Abrir tu editor en la línea |

**`[keys.card]`**: el cursor sobre la tarjeta de un thread

| Acción | Default | Qué hace |
|---|---|---|
| `toggle` | `enter` | Abrir o plegar la tarjeta |
| `reply` | `r` | Responder |
| `edit` | `e` | Editar tu último comentario |
| `resolve` | `x` | Resolver o reabrir |
| `delete` | `D` | Borrar el thread, preguntando antes |
| `ask_claude` | `R` | Que lo responda Claude |

**`[keys.compose]`**: escribiendo un comentario

| Acción | Default | Qué hace |
|---|---|---|
| `save` | `alt+enter` `alt+s` `ctrl+s` | Guardar el comentario |
| `cancel` | `esc` | Cancelar |

**`[keys.thread_list]`**: la lista de threads

| Acción | Default | Qué hace |
|---|---|---|
| `up` | `up` | Subir |
| `down` | `down` | Bajar |
| `open` | `enter` | Ir al thread |
| `resolve` | `x` | Resolver o reabrir |
| `delete` | `D` | Borrar, preguntando antes |
| `ask_claude` | `R` | Que lo responda Claude |
| `toggle_resolved` | `o` | Ocultar o mostrar los resueltos |
| `close` | `esc` | Cerrar |

**`[keys.finder]`**: el buscador de ficheros

| Acción | Default | Qué hace |
|---|---|---|
| `up` | `up` `ctrl+p` | Subir |
| `down` | `down` `ctrl+n` | Bajar |
| `open` | `enter` | Abrir el fichero |
| `close` | `esc` | Cerrar |

**`[keys.worktree_menu]`**: el menú de worktrees

| Acción | Default | Qué hace |
|---|---|---|
| `up` | `up` | Subir |
| `down` | `down` | Bajar |
| `switch` | `enter` | Cambiar a él |
| `new` | `n` | Crear uno |
| `delete` | `D` | Borrarlo |
| `clean_merged` | `C` | Borrar los mergeados limpios |
| `close` | `esc` `q` | Cerrar |

**`[keys.worktree_name]`**: el nombre de un worktree nuevo

| Acción | Default | Qué hace |
|---|---|---|
| `create` | `enter` | Crearlo |
| `cancel` | `esc` | Cancelar |

**`[keys.claude]`**: dentro de Claude

| Acción | Default | Qué hace |
|---|---|---|
| `leave` | `ctrl+space` | Volver a los ficheros |
| `prev_worktree` | `ctrl+up` | Worktree anterior |
| `next_worktree` | `ctrl+down` | Worktree siguiente |

**`[keys.help]`**: la ayuda

| Acción | Default | Qué hace |
|---|---|---|
| `up` | `up` | Subir |
| `down` | `down` | Bajar |
| `page_up` | `pgup` `ctrl+u` | Página arriba |
| `page_down` | `pgdown` `ctrl+d` | Página abajo |
| `top` | `home` | Volver arriba |
| `close` | `esc` `q` | Cerrar |

**`[keys.themes]`**: el selector de temas

| Acción | Default | Qué hace |
|---|---|---|
| `up` | `up` | Probar el anterior |
| `down` | `down` | Probar el siguiente |
| `keep` | `enter` | Quedárselo |
| `cancel` | `esc` `q` | Volver al que había |

**`[keys.confirm]`**: las preguntas de sí o no

| Acción | Default | Qué hace |
|---|---|---|
| `yes` | `y` `enter` | Sí |
| `no` | `n` `esc` `q` | No |

## Temas

`t` abre el selector. Vienen cuatro paletas de serie:

| Nombre | Qué es |
|--------|--------|
| `gruvbox-dark` | El default: cálido, poco contraste, oscuro |
| `gruvbox-dark-hard` | El mismo sobre el bg0 *hard* (`#1d2021`), el que traen kitty, alacritty y la mayoría de ports de terminal |
| `gruvbox-light` | La misma paleta sobre papel, para sitios con luz |
| `vesper` | Casi monocromo oscuro, con naranja y menta como únicos acentos |

Moverte por la lista **aplica** el tema de verdad: los paneles siguen ahí detrás del
overlay, que es la única forma de saber si un tema se lee bien en un diff. `enter` lo
deja puesto y lo recuerda en `state.json`; `esc` devuelve el que tenías.

En el fichero de config, `theme = "vesper"` elige la paleta base de arranque. Manda
lo último que hayas dicho: si alguna vez elegiste uno con `t`, ese gana; mientras no
lo hayas hecho, manda el fichero. Las claves de color sueltas (`focus = "#ff00ff"`,
`[syntax]`) son tuyas y se aplican **encima** de cualquier tema, también al cambiar
de tema con `t`.

En [`themes/`](../../themes/) hay además paletas listas para copiar al config —
`omarchy.toml` es la ochre cálida con la que refiner nació. Solo llevan el chrome;
los colores de sintaxis caen a los grupos Gruvbox de serie.

## Lenguajes

De OpenTUI vienen **TypeScript** (`.ts .tsx .mts .cts`), **JavaScript**
(`.js .jsx .mjs .cjs`), **Markdown** (`.md .markdown`) y **Zig** (`.zig`).

Las demás las trae refiner en `assets/parsers/`: **JSON** (`.json`), **TOML**
(`.toml`), **CSS** (`.css`), **SCSS** (`.scss`), **HTML** (`.html .htm`) y **XML**
(`.xml .svg`). Van compiladas a WebAssembly y se cargan desde disco, así que
refiner no hace ninguna petición de red por su cuenta — ni al arrancar ni nunca.
`scripts/fetch-parsers.ts` las regenera y documenta de dónde sale cada una.

Cualquier otra extensión se muestra sin colorear, sin errores ni ruido.

Si instalas el binario compilado, copia `refiner-assets/` junto a él: ahí viajan
las gramáticas, y sin ese directorio el highlighting se apaga en silencio.

## Estado

Las preferencias que refiner escribe él mismo van aparte, en
`~/.config/refiner/state.json`: el ancho del árbol (`[` `]`), el auto-hide (`b`) y el
tema que hayas elegido con `t`.
La vista **no** se persiste: cada sesión arranca en DIFF, y CHANGES/ALL tampoco —
cada sesión arranca en CHANGES.
