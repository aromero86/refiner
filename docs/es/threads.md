# Threads y agentes

[English](../threads.md)

refiner comparte el store con la extensión **Refiner** de VSCode: los threads viven
en `.refiner/comments.json` en la raíz del repo, y humanos, editor y agentes leen y
escriben el mismo fichero. refiner guarda en disco en cuanto creas, editas o borras
algo — un comentario que solo existiera en memoria sería invisible para los otros dos
clientes.

Y al revés: **refiner se recarga solo**. Vigila `.refiner/` y `.git/`, así que cuando
un agente responde a un thread, o haces `git add` en otra terminal, lo ves aparecer
sin pulsar nada. Conserva dónde estabas — fichero abierto, línea, selección y foco.

Vigila también **el working tree**, así que si un agente edita código el diff se
actualiza solo. Eso necesita un watch recursivo, y para que un `bun install` no
provoque una tormenta de recargas, qué rutas ignorar **lo decide git**
(`git ls-files --others --directory --ignored`) en vez de una lista negra escrita a
mano: se respeta tu `.gitignore` tal cual. La lista se calcula al arrancar, así que un
directorio que pase a estar ignorado más tarde no se filtra hasta el siguiente
lanzamiento.

Mientras estés escribiendo un comentario no se refresca por debajo — sería hostil
recargar a media redacción, y el store se reconstruiría bajo el textarea. Se guarda el
evento y se aplica en cuanto guardas o cancelas. Leer sí: con el cursor sobre una
tarjeta, la respuesta de un agente aparece en ella y el cursor se queda donde estaba.
Para desactivarlo del todo: `watch = false` en el config.

## Vocabulario

Dos conceptos, y la UI usa siempre estas palabras para no confundirlos:

- **Thread** — está anclado a `(fichero, rango de líneas)`, tiene `status` y
  contiene **uno o más comentarios**. Es lo que cuenta el header, lo que lista `c`,
  lo que marca el `●` del árbol y la banda del minimapa, la tarjeta que ves en el
  diff, y lo que borras con `D` o resuelves con `x`.
- **Comentario** — un mensaje dentro de un thread: autor, rol y cuerpo. Es lo que
  añade `r` (responder) y lo que edita `e`.

La cabecera de la tarjeta nombra a quien **abrió** el thread y su severidad; la línea
de preview cita el **último** comentario, que es lo nuevo. En la lista de `c`, `+2`
detrás del autor significa que ese thread tiene dos comentarios más además del
primero. Un thread `[moved]` (`· moved from L38` en su cabecera) es uno cuyo código se
encontró en otra línea y se reancló solo; uno `[lost]` (`· lost — was L38-40`) es uno
cuyo fichero ya no existe o cuyo texto no se encuentra. Ninguno desaparece del panel:
una tarjeta sin línea exacta se coloca bajo la línea anterior más cercana y dice su
rango (`· L38-40`).

## Esquema de `.refiner/comments.json`

Es un **contrato** compartido con la extensión de VSCode y con los agentes: la forma
del fichero no es propiedad de ningún cliente, así que ninguno la cambia por su
cuenta.

```jsonc
{
  "version": 1,
  "threads": [
    {
      "id": "t-ms9j4trq-1",
      "file": "src/app.ts",                    // ruta relativa al repo, con /
      "range": { "start": 84, "end": 86 },     // 1-based, inclusivo
      "status": "open",                        // "open" | "resolved"
      "comments": [
        {
          "id": "c-ms9j4trq-2",
          "author": "angel",                   // libre
          "role": "user",                      // "user" (humano) | "assistant" (agente)
          "body": "[suggestion] Usa el índice byFile en lugar de scan completo.",
          "createdAt": "2026-07-31T22:44:09.025Z"   // ISO-8601
        }
      ],
      "anchor": { "lines": [], "before": [], "after": [] }  // opcional; lo mantienen refiner y VSCode
    }
  ]
}
```

Reglas del formato:

- **`anchor` es el snapshot de contenido** (las líneas del thread más tres de
  contexto a cada lado) con el que refiner y la extensión reanclan los threads
  cuando el código se mueve: los dos lo capturan al crear un thread, lo rellenan si
  falta y corrigen `range` cuando encuentran el texto en otra línea. Un thread cuyo
  texto ya no aparece se marca `lost` en el TUI y conserva su `range`. Los
  agentes **no** lo escriben. Cualquier campo que no reconozcas se conserva.
- **Serialización**: `JSON.stringify(data, null, 2)` más un `\n` final. Es
  literalmente lo que escriben refiner y la extensión, así que no se pelean por el
  whitespace en git; escribe igual desde un agente.
- **JSON inválido**: refiner enseña un banner de error y arranca con un store vacío;
  la extensión avisa y se queda con lo último que pudo leer. El fichero no se pierde
  en ninguno de los dos casos, pero nadie ve los threads hasta arreglarlo.
- **`range` es 1-based e inclusivo**, sobre el lado NUEVO del diff (los números que
  ve el humano en el gutter).

Convenciones de severidad (prefijo en `body`, opcional pero recomendado):

- `[must-fix]` — bug, vulnerabilidad o data loss
- `[suggestion]` — mejora concreta con razón clara
- `[question]` — algo que no entiendes, pide aclaración
- `[nit]` — detalle menor pero accionable

## Regla crítica para agentes

**Los agentes NUNCA marcan threads como `resolved` ni los borran.** Cuando un agente
responde o aplica un cambio, deja `status = "open"` y añade un comentario nuevo
describiendo qué hizo. **Cerrar es decisión humana** — el humano valida el cambio y
borra el thread con `D` en refiner, o pulsa ✓ en VSCode.

(En refiner, `x` sobre la tarjeta es lo que escribe `status: "resolved"` — y lo que
lo deshace. Una tarjeta resuelta se pliega a una fila apagada `┃ ✓ …`; `enter` sigue
desplegándola.)

## Skills

El repo trae las skills de Claude Code que mueven este flujo, en
[`skills/`](../../skills/):

| Skill | Para qué |
|-------|----------|
| `refine-review` | Revisar el diff actual y dejar threads nuevos en `.refiner/comments.json`. No toca código. |
| `refine-resolve` | Leer los threads abiertos (los de código y los de la interfaz), aplicar los cambios pedidos y responder en cada uno. No resuelve ni borra nada. |
| `refine-web` | Pedirte la URL y abrir Chrome con el overlay de review encima. |

Instalación, desde el clon de refiner:

```bash
bun run install-skills                    # ~/.claude/skills — todos tus proyectos
bun run install-skills --project          # ./.claude/skills — solo el repo actual
bun run install-skills --project ../otro  # ./.claude/skills de otro repo
bun run install-skills --uninstall        # quitarlas
```

Instala por symlink, así que un `git pull` de refiner actualiza también las skills.
Es idempotente: re-ejecutarlo no rompe nada.

Nunca sobrescribe lo que no ha creado él. Si ya tienes un directorio propio con ese
nombre, se planta y te dice que lo muevas tú — ni siquiera `--force` lo borra,
porque eso sería tirar trabajo tuyo por un flag. `--force` solo sirve para repuntar
un symlink que apunte a otro sitio. Y `--uninstall` únicamente borra sus propios
enlaces.

Si prefieres no depender del clon, copia los directorios de [`skills/`](../../skills/) a
mano en lugar de usar el script.

Luego, dentro de Claude Code: `/refine-review` para que revise, `/refine-resolve`
para que aplique. Después pulsa `r` en refiner y verás sus respuestas.

Las mismas skills sirven si usas la extensión de VSCode: el store es el mismo.
