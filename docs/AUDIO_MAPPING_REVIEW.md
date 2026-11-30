# Mapa funcional de audio para revisión

Los 236 audios del paquete privado de revisión están inventariados con su
`asset_key` y duración. El propietario autorizó **publicar los 236 MP3** en
`public/assets/audio/final/`, aunque la revisión contractual de la procedencia de
ElevenLabs sigue pendiente. Esa autorización es del propietario: **no acredita aprobación
del proveedor ni cierra la revisión legal**. Solo se publican los 236 MP3; el ZIP, el
manifiesto, el README, los hashes y las notas de aprobación no se publican. Este documento
registra el mapeo, la integración publicada y los límites que quedan abiertos.

## Camino rápido

1. Lee el **bloque de estado** (§1): publicación del propietario y revisión
   contractual pendiente.
2. Revisa la **integración publicada** (§1.1): qué eventos están cableados y cómo se
   sirve el catálogo.
3. Revisa las **decisiones del propietario** (§6): D2–D13 quedan aplicadas; D1
   registra la publicación autorizada con revisión contractual pendiente.
4. Usa el **índice por día** (§5) para entrar al bloque del día que quieras revisar.
5. En cada tabla, la columna *Evento* conserva el `candidato` histórico del review. La
   autoridad de ejecución es `src/domain/audioPackBoundary.ts`.

---

## 1. Bloque de estado: publicación y revisión contractual

> **PUBLICACIÓN: 236 de 236 MP3 publicados por decisión del propietario.**
> La revisión contractual de la procedencia de ElevenLabs sigue **pendiente**; no se
> afirma aprobación del proveedor.
>
> **MAPEO: 229 de 236 tienen evento funcional o respaldo aprobado; 7 quedan
> explícitamente sin evento y no se inventa ninguno.**

| Hecho | Estado |
|---|---|
| Audio dentro de `public/` | **236 archivos** bajo `public/assets/audio/final/` |
| Audio dentro de `dist/` o del bundle | **236 archivos**, verificados por `npm run verify:pages` |
| Catálogo publicado | `src/domain/publishedAudioAssets.ts`, 236 filas `asset_key` → `src` → duración |
| Rutas | `assets/audio/final/<campanas|efectos|locuciones|musicas>/<archivo>.mp3`, ASCII en minúsculas, sin espacios ni acentos |
| Integridad | **236/236** SHA-256 y tamaño coinciden con el paquete fuente; total 31.093.847 bytes |
| `AUDIO_CATALOG` de respaldo | Sigue en `tones`/`silent`; no duplica las 236 entradas `file` |
| `asset_key` con evento resuelto | **229 de 236** (`src/domain/audioPackBoundary.ts`) |
| `asset_key` explícitamente sin evento | **7 de 236**, con motivo tipado |
| Eventos cableados | Bienvenida explícita, introducción con bloqueo real del juego, pista de regalo, ayuda de juego separada, reacción, cierre, regalo, puerta, campanas, reacciones de los días 2/6, pasos del día 11, cuenta atrás y estilos del día 7, música/pasos de juego, cristales del día 24, música de calendario/misión/misterio/celebración y los seis momentos del especial del día 25 |
| Aprobación por ítem en el manifiesto | 17 + 6 = 23 de 236; el resto sigue como propuesta o sin estado. La publicación no convierte esas filas en aprobadas |
| Autorización de publicación | **Decisión del propietario**; revisión contractual y de licencia aún pendiente |
| Datos privados publicados | **Ninguno**: sin ZIP, manifiesto, README, hashes, fotos personales, grabaciones familiares, ubicaciones de regalos ni PIN |

La licencia general condicionada por el plan Creator de ElevenLabs **no es una
autorización final** de esta experiencia. El propietario decidió publicar asumiendo esa
incertidumbre; este documento no emite asesoramiento jurídico ni afirma que el proveedor
haya aprobado la publicación.

### 1.1 Integración publicada

La implementación sirve los MP3 finales desde el build estático:

| Pieza | Comportamiento |
|---|---|
| Origen | Solo los 236 MP3 del paquete privado se copiaron a `public/assets/audio/final/`; el ZIP y sus metadatos quedaron fuera |
| Catálogo | `src/domain/publishedAudioAssets.ts` contiene clave, ruta pública y duración verificada de cada recurso |
| Runtime | `src/audio/audioPackRuntime.ts` resuelve el momento semántico y reproduce el MP3 final con el manager compartido |
| Puente | `src/audio/audioPackBridge.ts` usa el MP3 final; el catálogo sintético queda solo como respaldo si falta una clave |
| Build | `public/` se copia a `dist/`; cada MP3 sigue `VITE_BASE_PATH` como el resto de assets |
| Verificación | `npm run verify:pages` exige 236 MP3 en `dist/`, HTTP 200 para cada URL y ausencia de ZIP/manifiesto/README |
| Fallo seguro | Una descarga fallida deja la app en silencio y nunca bloquea una misión |
| Campanas | MP3 final si está disponible; campana sintetizada si la clave desaparece |
| Sin arnés | Se eliminó el middleware dev, la ruta `/__local-audio/`, el panel de prueba local y el plugin del ZIP |

Decisiones aplicadas:

| Decisión | Aplicación publicada |
|---|---|
| D1 | El propietario autorizó publicar los 236 MP3; la revisión contractual sigue abierta |
| D2 | Los 236 están publicados; 229 con evento o respaldo aprobado y 7 sin evento explícito |
| D3 | Bienvenida integrada tras interacción explícita; el día 25 tiene seis eventos propios |
| D4 | Namespace nuevo basado en `asset_key`; el catálogo sintético de respaldo no cambia |
| D5 | Día 07 se considera promoción del operador |
| D6 | Locución del día 07 publicada; cuenta atrás y seis estilos publicados y activos por `asset_key`; base instrumental sigue `authorized: false`; la letra mostrada es la tradicional «Arre borriquito» |
| D7 | `music.celebration` suena al completar las 24 estrellas; `effect.celebration` se mantiene por regalo |
| D8 | `music.ambient` en calendario, `music.mission` en misiones normales y `music.mystery` en el conjunto de misterio; `music.dance` y `music.finale` conservan sus acuerdos |
| D9 | Específica del día primero; comunes solo como respaldo |
| D10 | Día 24 elige variante completa con `stars >= total` |
| D11 | Día 08/13/20/22 sin evento permanecen sin mapeo |
| D12 | Tiempo se sirve manualmente; no se cablea a la extensión de 30 s |
| D13 | Se acepta 5,840 s y no se trunca la locución |

### 1.2 Revisión nativa anterior

La revisión nativa de una fase anterior quedó bloqueada por un identificador de linaje
incoherente. Esta entrega **no afirma que ese bloqueo se haya resuelto** y no simula ni
reescribe la revisión. La autorización de publicación es una decisión separada del
propietario y no sustituye esa revisión.

## 2. Qué se verificó y qué no

| Verificado en esta revisión | Método |
|---|---|
| 236/236 archivos presentes en el ZIP | listado de las 238 entradas (236 MP3 + README + manifest) |
| 236/236 SHA-256 y tamaños coinciden con el manifiesto | recálculo en streaming sobre el ZIP, sin extraer audio |
| 0 grupos de bytes duplicados | conteo de SHA-256 únicos sobre los 236 |
| 0 MP3 no declarados en el manifiesto | comparación de rutas |
| Los 8 documentos fuente del manifiesto existen y su SHA-256 coincide | recálculo sobre el paquete privado |
| Las cifras del manifiesto cuadran | 214+6+12+4 = 236; 5+12+213+6 = 236; 17+6+191+18+4 = 236; 17+4+183+10+22 = 236 |
| Tamaños de archivo repetidos no son duplicados | 12163 B ×4 (campanas), 17597 B ×4, 46018 B ×8 y otros; 0 grupos de SHA-256 repetidos |
| Los 236 MP3 publicados coinciden con el ZIP | SHA-256 y tamaño de cada archivo publicado contra el original: 236/236 |
| El build contiene exactamente 236 MP3 | `npm run verify:pages -- Calendario_adviento`: 236 archivos en `dist/` |
| El build no publica archivos privados | Sin `.zip`, `manifest.json` ni README del paquete en `dist/` |
| Todas las rutas de audio resuelven | 236 URL bajo el base de Pages devuelven HTTP 200 |
| No quedan restos del arnés | Sin `__local-audio`, `VITE_LOCAL_AUDIO`, `LOCAL_AUDIO_ZIP` ni `localAudioPlugin` en `src/`, `test/`, `scripts/` o `dist/` |

No verificado, y por tanto fuera de este documento:

- Reproducción real en navegador o dispositivo: la QA de altavoces, autoplay y
  suspensión sigue pendiente (`docs/QA_AUDIO.md`).
- Licencia, derechos o cesión por ítem, y la revisión contractual de la procedencia de
  ElevenLabs.
- Que el texto hablado de cada MP3 coincida con su `purpose`; no se escuchó ni transcribió.
- Sincronía real de las locuciones temporizadas contra la pista musical definitiva.
- La revisión nativa anterior sigue bloqueada (§1.2) y no se ha eludido.

## 3. Integración real hoy: producción

El catálogo sintético (`src/domain/audioCatalog.ts`) sigue con sus ids de respaldo y
**ninguna entrada `file`**. Los 236 finales viven en el catálogo publicado:

| Grupo | Recursos | Qué significa |
|---|---:|---|
| Publicados | 236 | Copiados a `public/assets/audio/final/` y servidos por el build estático; SHA-256 verificado contra el paquete fuente |
| Con evento funcional en `audioPackBoundary` | 229 | Slot derivado del `asset_key` y resuelto por el evento semántico; no hay eventos inventados |
| Sin evento explícito | 7 | Lista tipada en `UNMAPPED_AUDIO_REASONS`; se publican y catalogan, pero no disparan ningún evento |
| Cableados desde la app | Bienvenida explícita, introducción, pista, reacción, cierre, regalo, puerta, campanas, música/pasos de juego, zanahoria del día 4, bola de nieve del día 5, regalo/progreso del día 12, cofre del día 14, cristales del día 24, música de calendario/misión/misterio/celebración y los seis momentos del día 25 | `App.tsx`, `MissionPanel`, `DanceGame`, `ReindeerMazeGame`, `SnowballTossGame`, `CatchGiftsGame`, `MathLockGame`, `BellSimonGame`, `MemoryCrystal`, `FinaleGame` |
| Catálogo sintético de respaldo | 12 ids | Solo cubre el fallback cuando una clave publicada no está disponible |
| Audio en `public/` o `dist/` | 236 | Verificado por test y por `npm run verify:pages` |

El puente publicado (`src/audio/audioPackBridge.ts`) reproduce el MP3 final y conserva el
fallback sintético. El build de producción contiene las 236 rutas de audio y ningún
mecanismo de importación adicional.

## 4. Cómo leer las tablas

Cada fila es un recurso del ZIP, en el orden del manifiesto. Columnas:

| Columna | Contenido |
|---|---|
| `asset_key` | Identificador del manifiesto, literal. |
| Archivo | Ruta relativa dentro de `Trasto_Audios_Finales/`. |
| Día/cat | Día de campaña (`00`, `01`–`25`, `99`) y categoría (`voz`, `música`, `efecto`, `campana`). |
| Duración | `mm:ss,mmm` exacto, convertido de `duration_ms`. |
| Evento | `candidato · <símbolo real>` si el código de la misión modela ese evento; `sin mapeo funcional aprobado` si no. **Ningún candidato está aprobado para publicación; los seis momentos del especial del día 25 sí están cableados en producción.** |
| Condiciones | Clase de reproducción (leyenda siguiente). |
| Cruce audio | Cómo convive con música u otros canales (leyenda siguiente). |
| Aprobación | Valor del manifiesto: `Aprobado/CSV`, `Promoción operador`, `Propuesta`, `Propuesta previa`, `Prop. locución`, `Sin estado/ítem`. |
| Discrepancia | Solo conflictos propios del recurso. La falta de cableado y de aprobación de publicación es global (§1, §3) y no se repite 236 veces. |

Clases de reproducción:

| Clase | Regla | Cruce |
|---|---|---|
| `V1 · S` | Voz de misión: exige gesto previo, una voz a la vez, texto equivalente en pantalla, se detiene al salir de la misión. | Atenúa la música a 0,25 mientras suena; no solapa con otra voz. |
| `V2 · S` | Voz común: como `V1`, pero sustituible por la línea específica del día. | Igual que `V1`. |
| `M1 · N` | Música base en bucle: sin autoplay, una pista a la vez. | La voz la atenúa; no tiene ámbito de misión. |
| `M2 · N` | Fanfarria corta: una sola vez. | No debe solaparse con `effect.celebration`. |
| `E1 · S` | Efecto puntual fire-and-forget: nunca bloquea la lógica del juego. | No atenúa música; puede solaparse con voz. |
| `E2 · S` | Campana afinada: un tono por pulsación. | Sin música durante la secuencia reproducida. |

## 5. Índice navegable por día

| Día | Misión | Tipo | Recursos | Comunes que le afectan |
|---|---|---|---:|---|
| 01 | [El baile del duende](#dia-01) | `dance` | 16 | música `baile-duende`, `estrella-magica` |
| 02 | [La memoria de Trasto](#dia-02) | `memory` | 10 | `acierto`, `reintentar` |
| 03 | [La invasión roja](#dia-03) | `red-outfit` | 6 | `acierto`, `reintentar` |
| 04 | [El reno perdido](#dia-04) | `reindeer-maze` | 8 | `recoger-zanahoria`, `reintentar` |
| 05 | [Guerra de bolas de nieve](#dia-05) | `snowball-toss` | 8 | `bola-nieve`, `reintentar` |
| 06 | [Algo ha cambiado](#dia-06) | `spot-difference` | 8 | `acierto`, `reintentar` |
| 07 | [El villancico disparatado](#dia-07) | `karaoke` | 10 | `acierto` |
| 08 | [La palabra destrozada](#dia-08) | `word-scramble` | 7 | `acierto`, `reintentar` |
| 09 | [Los calcetines desaparejados](#dia-09) | `sock-pairs` | 8 | `acierto`, `reintentar` |
| 10 | [La fábrica de adornos](#dia-10) | `patterns` | 7 | `acierto`, `reintentar` |
| 11 | [El retrato imposible](#dia-11) | `guided-drawing` | 11 | — |
| 12 | [Lluvia de regalos](#dia-12) | `catch-gifts` | 6 | `recoger-regalo`, `estrella-magica` |
| 13 | [Prohibido reírse](#dia-13) | `no-laugh` | 7 | `estrella-magica` |
| 14 | [El cofre matemático](#dia-14) | `math-lock` | 8 | `cofre`, `reintentar`, música `misterio` |
| 15 | [Manos de duende](#dia-15) | `cup-pyramid` | 7 | `estrella-magica` |
| 16 | [El cuadro roto](#dia-16) | `jigsaw` | 5 | `acierto`, `estrella-magica` |
| 17 | [El duende silencioso](#dia-17) | `charades` | 5 | `acierto` |
| 18 | [Las campanas mágicas](#dia-18) | `bell-simon` | 7 | 4 campanas, sin música durante secuencias |
| 19 | [El taller desordenado](#dia-19) | `hidden-objects` | 8 | `acierto`, `reintentar` |
| 20 | [El saco misterioso](#dia-20) | `touch-bag` | 6 | `acierto`, música `misterio` |
| 21 | [El muñeco de nieve despistado](#dia-21) | `snowman-build` | 10 | `acierto`, `reintentar` |
| 22 | [El idioma secreto de los duendes](#dia-22) | `symbol-cipher` | 7 | `acierto`, `reintentar`, música `misterio` |
| 23 | [Una sorpresa para Trasto](#dia-23) | `craft` | 6 | `estrella-magica` |
| 24 | [La última gran misión](#dia-24) | `finale` | 18 | `cristal`, `trineo`, 4 campanas, música `final-navideno`, `misterio` |
| 25 | [Despedida física (carta y diploma)](#dia-25) | `no implementado` | 4 | `sobre-magico`, música `final-navideno` |
| **Total días 01–25** | | | **203** | |

Todos los días reciben además `effect.success`, `effect.celebration` y `effect.ui.tap` como candidatos globales.

Bloques comunes: [Bienvenida (00)](#dia-00-bienvenida) · [Locuciones comunes (99)](#dia-99-locuciones-comunes) · [Música](#musica) · [Efectos](#efectos) · [Campanas](#campanas)

---

## 6. Discrepancias y decisiones del propietario

| # | Discrepancia | Evidencia | Decisión necesaria |
|---|---|---|---|
| D1 | El propietario autorizó publicar los 236 MP3, pero la revisión contractual de la procedencia de ElevenLabs sigue pendiente. La licencia general del plan Creator no equivale a aprobación del proveedor. | `public/assets/audio/final/` con 236 MP3; `publishedAudioAssets.ts`; revisión contractual abierta. | Cerrar la revisión contractual/licencia; la publicación actual es una decisión del propietario con ese riesgo asumido. |
| D2 | La integración sería de 236 recursos, pero solo 23 tienen aprobación de contenido y 0 tienen aprobación de publicación. | `counts.by_approval_evidence`: 17 + 6 aprobados, 191 propuestas, 18 sin estado generado, 4 sin estado importado. | Elegir el subconjunto inicial; el resto queda fuera hasta nueva revisión. |
| D3 | Cobertura de días: el audio cubre 01–25 y comunes; la app tiene misiones 1–24 y añade un especial digital independiente del 25. El día 00 sigue fuera. | `SEASON.lastDay = 24` mantiene las misiones; `SPECIAL_DAY = 25` abre el especial; `voice.trasto.welcome` sigue sin pantalla. | Día 25 resuelto en producción; bienvenida sigue fuera de alcance. |
| D4 | `asset_key` y catálogo no comparten espacio de nombres: 226 recursos no tienen id y 1 id no tiene archivo. | `voice.trasto.celebrate` sin recurso; `voice.trasto.common.*` y `voice.trasto.dayNN.*` sin entrada. | Decidir si se reutilizan los 10 ids coincidentes o se abre un namespace nuevo por canal/día. |
| D5 | Día 07: el estado de revisión contradice la evidencia de aprobación. | Los 6 `dia07-estilo0N` tienen `source_review_status = Propuesta para revisión` y `approval_evidence = operator_approved_promotion`. | Aclarar cuál de los dos campos manda para estos 6 archivos. |
| D6 | Día 07: la locución existe, pero la base musical sigue sin autorizar; la letra mostrada es la tradicional «Arre borriquito». | `KARAOKE_CONTENT_CONFIG.authorized = false`; `instrumentalPath: null`; `lyricSource: 'traditional'` (letra tradicional en dominio público, sin instrumental configurado). | Decidir si se integra la locución antes de tener pista autorizada. |
| D7 | Colisión de fanfarrias: `music.celebration` (fanfarria) y `effect.celebration` comparten nombre y momento. | Manifiesto: «no simultánea con otro efecto equivalente»; `App.tsx` ya invoca `effect.celebration` al confirmar regalo. | Elegir cuál suena en la celebración y cuál se retira. |
| D8 | Música de fondo sin evento: hay 6 pistas y solo `music.dance` tenía arranque. | `music.ambient` existe como tono y nunca se invoca; el manifiesto reparte pistas por calendario, misión, misterio y final. El especial del día 25 usa `music.finale` en producción. | El resto de la política de música por superficie sigue pendiente. |
| D9 | Precedencia de locuciones no modelada: tres recursos comunes compiten con cierres específicos. | `comun-buscar-regalo` («solo si no hay cierre específico»), `comun-regalo-encontrado` («alternativa a cierres con recuento fijo»), `comun-arbol-completo` («si no se reprodujo cierre completo día 24»). | Aprobar una regla de precedencia explícita o excluir los comunes del primer corte. |
| D10 | Dos variantes para el mismo momento en el día 24. | `dia24-regalo-encontrado` y `dia24-regalo-encontrado-completo` se declaran alternativas. | Elegir la regla de selección (estrellas reales frente a pendientes). |
| D11 | Locuciones que el manifiesto asocia a eventos que el código no tiene. | `dia08-ayuda`, `dia08-error01`, `dia13-broma01/02`, `dia20-ayuda`, `dia22-ayuda` no tienen evento en sus juegos. | Aceptar que quedan sin mapeo, o abrir cambio de código (fuera de este documento). |
| D12 | Locuciones de tiempo con una duración de misión que no coincide. | `dia09-tiempo` y `dia15-tiempo` hablan de tiempo agotado, pero el juego ofrece extensión de 30 s (`*_EXTENSION_SECONDS = 30`). | Decidir si la locución suena antes o después de la extensión. |
| D13 | Desfase declarado en el audio aprobado del día 01. | `dia01-cuenta-atras` se describe como «versión aprobada de cinco segundos» y el MP3 dura 5840 ms. | Aceptar 5,84 s o reajustar la ventana de la cuenta atrás. |

### Resoluciones aplicadas en la integración publicada

El propietario autorizó B1–B11, publicó los 236 MP3 y resolvió D2–D13. La traducción a
código es la siguiente. La publicación es una decisión del propietario, no una aprobación
del proveedor:

| Decisión | Resolución local | Dónde |
|---|---|---|
| D1 | 236 MP3 publicados por decisión del propietario; revisión contractual pendiente y sin afirmar aprobación del proveedor | `docs/AUDIO.md`, `publishedAudioAssets.ts` |
| D2 | Los 236 están disponibles para probar; 229 con evento o respaldo aprobado y 7 sin evento explícito | `UNMAPPED_AUDIO_REASONS` |
| D3 | Bienvenida integrada en la vista principal tras interacción explícita; el día 25 tiene seis eventos propios | `WELCOME_AUDIO_KEY`; `SPECIAL_AUDIO_KEYS` |
| D4 | Namespace nuevo basado en `asset_key`; el catálogo de producción no cambia | `src/domain/audioPackBoundary.ts` |
| D5 | Día 07 se considera promoción del operador | manifiesto + review |
| D6 | Locución del día 07, cuenta atrás y seis estilos audibles por `asset_key`; base instrumental sigue `authorized: false`; la letra mostrada es la tradicional «Arre borriquito» | `KARAOKE_CONTENT_CONFIG`, `KARAOKE_STYLE_VOICES` |
| D7 | `music.celebration` suena al completar las 24 estrellas; `effect.celebration` se mantiene por regalo | `MUSIC_SURFACE_KEYS`, `playGiftConfirmed` |
| D8 | `music.ambient` en calendario, `music.mission` en misiones normales y `music.mystery` en el conjunto de misterio; `music.dance` y `music.finale` conservan sus acuerdos | `App.tsx`, `resolveMissionMusicSurface` |
| D9 | Específica del día primero; comunes solo como respaldo de acierto/error/pista/regalo | `resolveMissionCueKey` |
| D10 | Día 24 elige variante completa con `stars >= total` | `prefersCompleteGiftVariant` |
| D11 | Día 08/13/20/22 sin evento permanecen sin mapeo | `UNMAPPED_AUDIO_REASONS` |
| D12 | Tiempo se reproduce manualmente; no se cablea a la extensión de 30 s | reproducción manual adulta |
| D13 | Se acepta 5,840 s y no se trunca la locución | manifiesto local |

Resolución aplicada de D13: la locución aprobada dura 5,840 s y **se reproduce al
pulsar empezar** sin truncarse. La ventana de cuenta atrás se ajusta a seis segundos,
de modo que la música arranca solo cuando la locución ha terminado; el manifiesto pedía
medir la duración real y sincronizar el inicio de la música.


## 7. Propuesta de revisión por bloques

En lugar de 191 aprobaciones individuales, se propone revisar por función narrativa.
Cada bloque se aprueba o se rechaza en conjunto y solo entonces se integra.

**Estado actual:** el propietario autorizó publicar B1–B11. La tabla conserva las cifras
de aprobación del manifiesto (no todas las filas están aprobadas individualmente). Dentro
de esos once bloques, 229 recursos tienen evento funcional o respaldo aprobado y 7 quedan
explícitamente sin evento. La revisión contractual de la procedencia sigue abierta.

| Bloque | Qué agrupa | Recursos | Aprobado/CSV | Promoción operador | Propuesta | Sin estado/ítem |
|---|---|---:|---:|---:|---:|---:|
| **B1** | Bienvenida y locuciones comunes — Una sola entrada y diez alternativas transversales. | 11 | 1 | 0 | 10 | 0 |
| **B2** | Introducciones de misión — Apertura hablada de cada día. | 24 | 1 | 0 | 23 | 0 |
| **B3** | Cierres de misión (`superada`) — Cierre y felicitación al completar. | 24 | 1 | 0 | 23 | 0 |
| **B4** | Regalo encontrado — Narración al confirmar el regalo; incluye las dos variantes del día 24. | 25 | 1 | 0 | 24 | 0 |
| **B5** | Reacciones de acierto y error — Feedback inmediato de ronda. | 45 | 0 | 0 | 45 | 0 |
| **B6** | Pistas y ayudas — Ayuda pedida por el niño. | 8 | 0 | 0 | 8 | 0 |
| **B7** | Cues de mecánica, temporización y elección — Locuciones cortas atadas a un paso concreto del juego. | 73 | 13 | 6 | 54 | 0 |
| **B8** | Música — Seis pistas de fondo y fanfarria. | 6 | 0 | 0 | 0 | 6 |
| **B9** | Efectos — Doce efectos puntuales de juego e interfaz. | 12 | 0 | 0 | 0 | 12 |
| **B10** | Campanas — Cuatro notas afinadas para días 18 y 24. | 4 | 0 | 0 | 0 | 4 |
| **B11** | Día 25 — Especial digital: cuatro locuciones de saludo, petición, recepción y despedida, más el sobre mágico y la música final como recursos comunes. | 4 | 0 | 0 | 4 | 0 |
| **Total** | **Once bloques** | **236** | **17** | **6** | **191** | **22** |

Cada bloque se aprueba o se rechaza en conjunto. La aprobación de contenido del manifiesto
no equivale a autorización de publicación (§1, D1).

Los once bloques suman 236 recursos y cubren el paquete completo. La revisión propuesta
requiere, como máximo, once decisiones de contenido, no 191.

## 8. Recursos por día y categoría

`00` y `99` son agrupaciones del manifiesto, no días del calendario: `00` es la bienvenida
y `99` es el conjunto de locuciones comunes. Los recursos de música, efectos y campanas no
llevan día en el manifiesto y aparecen como `común`.

<a id="dia-00-bienvenida"></a>

### Bienvenida (día 00)

*voz común · 1 recurso · Aprobado/CSV 1 · publicado: 1 de 1 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.welcome` | `locuciones/trasto-bienvenida.mp3` | 00 · voz | 00:39,706 | aprobado · primera entrada explícita y repetición | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | solo suena tras pulsar el botón de bienvenida; sin audio queda el texto visible |

<a id="dia-99-locuciones-comunes"></a>

### Locuciones comunes (día 99)

*voz común · 10 recursos · Propuesta 10 · publicado: 10 de 10 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.common.acierto01` | `locuciones/comun-acierto01.mp3` | 99 · voz | 00:02,160 | aprobado · respaldo de acierto | V2 · S | como V1; sustituible por la línea del día | Aprobado · respaldo | solo suena cuando el día no tiene acierto específico |
| `voice.trasto.common.acierto02` | `locuciones/comun-acierto02.mp3` | 99 · voz | 00:02,480 | aprobado · respaldo de acierto | V2 · S | como V1; sustituible por la línea del día | Aprobado · respaldo | solo suena cuando el día no tiene acierto específico |
| `voice.trasto.common.acierto03` | `locuciones/comun-acierto03.mp3` | 99 · voz | 00:03,360 | aprobado · respaldo de acierto | V2 · S | como V1; sustituible por la línea del día | Aprobado · respaldo | solo suena cuando el día no tiene acierto específico |
| `voice.trasto.common.arbol-completo` | `locuciones/comun-arbol-completo.mp3` | 99 · voz | 00:08,720 | **sin mapeo funcional aprobado** | V2 · S | como V1; sustituible por la línea del día | Propuesta | la celebración de 24 estrellas la cubre `music.celebration` |
| `voice.trasto.common.buscar-regalo` | `locuciones/comun-buscar-regalo.mp3` | 99 · voz | 00:03,920 | aprobado · respaldo de pista | V2 · S | como V1; sustituible por la línea del día | Aprobado · respaldo | solo si el día no tiene pista específica |
| `voice.trasto.common.error01` | `locuciones/comun-error01.mp3` | 99 · voz | 00:02,640 | aprobado · respaldo de error | V2 · S | como V1; sustituible por la línea del día | Aprobado · respaldo | solo suena cuando el día no tiene error específico |
| `voice.trasto.common.error02` | `locuciones/comun-error02.mp3` | 99 · voz | 00:03,120 | aprobado · respaldo de error | V2 · S | como V1; sustituible por la línea del día | Aprobado · respaldo | solo suena cuando el día no tiene error específico |
| `voice.trasto.common.error03` | `locuciones/comun-error03.mp3` | 99 · voz | 00:03,840 | aprobado · respaldo de error | V2 · S | como V1; sustituible por la línea del día | Aprobado · respaldo | solo suena cuando el día no tiene error específico |
| `voice.trasto.common.pista` | `locuciones/comun-pista.mp3` | 99 · voz | 00:04,640 | aprobado · respaldo de pista | V2 · S | como V1; sustituible por la línea del día | Aprobado · respaldo | solo si el día no tiene pista específica; rota con `buscar-regalo` |
| `voice.trasto.common.regalo-encontrado` | `locuciones/comun-regalo-encontrado.mp3` | 99 · voz | 00:05,600 | candidato · confirmar regalo | V2 · S | como V1; sustituible por la línea del día | Propuesta | precedencia frente a cierres con recuento fijo no modelada |

<a id="musica"></a>

### Música

*6 recursos · Sin estado/ítem 6 · publicado: 6 de 6 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `music.dance` | `musicas/baile-duende.mp3` | común · música | 01:00,029 | candidato · `startDance` (música día 1) | M1 · N | una pista a la vez; la voz la atenúa | Sin estado/ítem | `music.dance` no existe en `AUDIO_CATALOG` |
| `music.celebration` | `musicas/fanfarria.mp3` | común · música | 00:07,549 | aprobado · completar las 24 estrellas | M2 · N | una pista a la vez; la voz la atenúa | Aprobado | `effect.celebration` sigue sonando por regalo; la fanfarria marca las 24 estrellas |
| `music.finale` | `musicas/final-navideno.mp3` | común · música | 01:00,082 | `special.finale-music` | M1 · N | una pista a la vez; la voz la atenúa | Sin estado/ítem | Implementado local solo en el especial del día 25; publicación pendiente |
| `music.mission` | `musicas/misiones.mp3` | común · música | 00:45,035 | aprobado · misiones normales | M1 · N | una pista a la vez; la voz la atenúa | Aprobado | días 1 (baile) y 18 (secuencias de campanas) quedan fuera |
| `music.mystery` | `musicas/misterio.mp3` | común · música | 00:45,035 | aprobado · misiones de misterio | M1 · N | una pista a la vez; la voz la atenúa | Aprobado | días 14, 20, 22 y 24 |
| `music.ambient` | `musicas/taller-navideno.mp3` | común · música | 01:00,082 | aprobado · calendario | M1 · N | una pista a la vez; la voz la atenúa | Aprobado | arranca tras la primera interacción explícita |

<a id="efectos"></a>

### Efectos de juego e interfaz

*12 recursos · Sin estado/ítem 12 · publicado: 12 de 12 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `effect.success` | `efectos/acierto.mp3` | común · efecto | 00:01,000 | candidato · `onCompleteMission` (`effect.success`) | E1 · S | fire-and-forget; no atenúa música | Sin estado/ítem | el id se invoca, pero resuelve a tono sintético: el MP3 no se carga |
| `effect.snowball` | `efectos/bola-nieve.mp3` | común · efecto | 00:01,000 | candidato · `recordSnowballThrow` (acierto) | E1 · S | fire-and-forget; no atenúa música | Sin estado/ítem | `effect.snowball` no existe en el catálogo |
| `effect.chest` | `efectos/cofre.mp3` | común · efecto | 00:02,000 | candidato · `submitMathCode = unlocked` | E1 · S | fire-and-forget; no atenúa música | Sin estado/ítem | `effect.chest` no existe en el catálogo |
| `effect.crystal` | `efectos/cristal.mp3` | común · efecto | 00:03,000 | candidato · `completeFinalCrystal` | E1 · S | fire-and-forget; no atenúa música | Sin estado/ítem | `effect.crystal` no existe; se reutiliza en 3 cristales |
| `effect.celebration` | `efectos/estrella-magica.mp3` | común · efecto | 00:02,000 | candidato · `onConfirmGift` (`effect.celebration`) | E1 · S | fire-and-forget; no atenúa música | Sin estado/ítem | el id se invoca con tono sintético; choca con la fanfarria |
| `effect.door` | `efectos/puerta.mp3` | común · efecto | 00:02,000 | candidato · `handleOpenDay` | E1 · S | fire-and-forget; no atenúa música | Sin estado/ítem | `effect.door` no existe en el catálogo |
| `effect.gift` | `efectos/recoger-regalo.mp3` | común · efecto | 00:01,000 | candidato · `stepCatchGame` (regalo recogido) | E1 · S | fire-and-forget; no atenúa música | Sin estado/ítem | `effect.gift` no existe en el catálogo |
| `effect.carrot` | `efectos/recoger-zanahoria.mp3` | común · efecto | 00:01,000 | candidato · `moveReindeer` (zanahoria) | E1 · S | fire-and-forget; no atenúa música | Sin estado/ítem | `effect.carrot` no existe en el catálogo |
| `effect.error` | `efectos/reintentar.mp3` | común · efecto | 00:01,000 | candidato · error de ronda (varias misiones) | E1 · S | fire-and-forget; no atenúa música | Sin estado/ítem | `effect.error` no existe; el catálogo solo tiene `effect.ui.tap` |
| `effect.envelope` | `efectos/sobre-magico.mp3` | común · efecto | 00:03,000 | `special.envelope` | E1 · S | fire-and-forget; no atenúa música | Sin estado/ítem | Implementado local solo en el especial del día 25; publicación pendiente |
| `effect.ui.tap` | `efectos/toque.mp3` | común · efecto | 00:00,480 | candidato · pulsación de botón | E1 · S | fire-and-forget; no atenúa música | Sin estado/ítem | `effect.ui.tap` existe pero nunca se invoca |
| `effect.sleigh` | `efectos/trineo.mp3` | común · efecto | 00:04,000 | candidato · `isFinalMissionComplete` (despegue) | E1 · S | fire-and-forget; no atenúa música | Sin estado/ítem | `effect.sleigh` no existe en el catálogo |

<a id="campanas"></a>

### Campanas afinadas

*4 recursos · Sin estado/ítem 4 · publicado: 4 de 4 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `effect.bell.do` | `campanas/campana-do.mp3` | común · campana | 00:00,700 | candidato · `pressSimonBell` / memoria final | E2 · S | silencio musical durante la secuencia | Sin estado/ítem | el id existe con 261.63 Hz; `BellSimonGame` es mudo por diseño |
| `effect.bell.fa` | `campanas/campana-fa.mp3` | común · campana | 00:00,700 | candidato · `pressSimonBell` / memoria final | E2 · S | silencio musical durante la secuencia | Sin estado/ítem | el id existe con 349.23 Hz; `BellSimonGame` es mudo por diseño |
| `effect.bell.mi` | `campanas/campana-mi.mp3` | común · campana | 00:00,700 | candidato · `pressSimonBell` / memoria final | E2 · S | silencio musical durante la secuencia | Sin estado/ítem | el id existe con 329.63 Hz; `BellSimonGame` es mudo por diseño |
| `effect.bell.re` | `campanas/campana-re.mp3` | común · campana | 00:00,700 | candidato · `pressSimonBell` / memoria final | E2 · S | silencio musical durante la secuencia | Sin estado/ítem | el id existe con 293.66 Hz; `BellSimonGame` es mudo por diseño |

<a id="dia-01"></a>

### Día 01 — El baile del duende

*16 recursos · Aprobado/CSV 16 · publicado: 16 de 16 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day01.cuenta-atras` | `locuciones/dia01-cuenta-atras.mp3` | 01 · voz | 00:05,840 | candidato · `startDance` (cuenta atrás) | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | 5 s declarados en el manifiesto frente a 5840 ms de audio |
| `voice.trasto.day01.introduccion` | `locuciones/dia01-introduccion.mp3` | 01 · voz | 00:22,880 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |
| `voice.trasto.day01.orden01` | `locuciones/dia01-orden01.mp3` | 01 · voz | 00:01,040 | candidato · `activeDanceCue` (música + 4 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |
| `voice.trasto.day01.orden02` | `locuciones/dia01-orden02.mp3` | 01 · voz | 00:01,040 | candidato · `activeDanceCue` (música + 8 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |
| `voice.trasto.day01.orden03` | `locuciones/dia01-orden03.mp3` | 01 · voz | 00:01,120 | candidato · `activeDanceCue` (música + 12 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |
| `voice.trasto.day01.orden04` | `locuciones/dia01-orden04.mp3` | 01 · voz | 00:01,680 | candidato · `activeDanceCue` (música + 16 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |
| `voice.trasto.day01.orden05` | `locuciones/dia01-orden05.mp3` | 01 · voz | 00:01,840 | candidato · `activeDanceCue` (música + 20 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |
| `voice.trasto.day01.orden06` | `locuciones/dia01-orden06.mp3` | 01 · voz | 00:01,840 | candidato · `activeDanceCue` (música + 24 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |
| `voice.trasto.day01.orden07` | `locuciones/dia01-orden07.mp3` | 01 · voz | 00:01,360 | candidato · `activeDanceCue` (música + 28 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |
| `voice.trasto.day01.orden08` | `locuciones/dia01-orden08.mp3` | 01 · voz | 00:02,000 | candidato · `activeDanceCue` (música + 32 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | pausa estatua 32→36 s |
| `voice.trasto.day01.orden09` | `locuciones/dia01-orden09.mp3` | 01 · voz | 00:01,440 | candidato · `activeDanceCue` (música + 36 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |
| `voice.trasto.day01.orden10` | `locuciones/dia01-orden10.mp3` | 01 · voz | 00:01,120 | candidato · `activeDanceCue` (música + 40 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |
| `voice.trasto.day01.orden11` | `locuciones/dia01-orden11.mp3` | 01 · voz | 00:00,960 | candidato · `activeDanceCue` (música + 44 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |
| `voice.trasto.day01.orden12` | `locuciones/dia01-orden12.mp3` | 01 · voz | 00:01,440 | candidato · `activeDanceCue` (música + 48 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |
| `voice.trasto.day01.regalo-encontrado` | `locuciones/dia01-regalo-encontrado.mp3` | 01 · voz | 00:11,680 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |
| `voice.trasto.day01.superada` | `locuciones/dia01-superada.mp3` | 01 · voz | 00:15,360 | candidato · `isDanceComplete` | V1 · S | atenúa música a 0,25; una voz a la vez | Aprobado/CSV | — |

<a id="dia-02"></a>

### Día 02 — La memoria de Trasto

*10 recursos · Propuesta 10 · publicado: 10 de 10 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day02.acierto01` | `locuciones/dia02-acierto01.mp3` | 02 · voz | 00:02,160 | candidato · `flipMemoryCard` (pareja) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day02.acierto02` | `locuciones/dia02-acierto02.mp3` | 02 · voz | 00:02,240 | candidato · `flipMemoryCard` (pareja) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day02.acierto03` | `locuciones/dia02-acierto03.mp3` | 02 · voz | 00:02,880 | candidato · `flipMemoryCard` (pareja) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day02.error01` | `locuciones/dia02-error01.mp3` | 02 · voz | 00:02,800 | candidato · `resolveMemoryMismatch` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day02.error02` | `locuciones/dia02-error02.mp3` | 02 · voz | 00:02,560 | candidato · `resolveMemoryMismatch` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day02.error03` | `locuciones/dia02-error03.mp3` | 02 · voz | 00:02,800 | candidato · `resolveMemoryMismatch` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day02.introduccion` | `locuciones/dia02-introduccion.mp3` | 02 · voz | 00:25,280 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day02.regalo-encontrado` | `locuciones/dia02-regalo-encontrado.mp3` | 02 · voz | 00:13,120 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | condición «si ya encontró 1 y 2 y no otros» no modelada |
| `voice.trasto.day02.superada` | `locuciones/dia02-superada.mp3` | 02 · voz | 00:16,400 | candidato · `isMemoryComplete` (6 parejas) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day02.ultima-pareja` | `locuciones/dia02-ultima-pareja.mp3` | 02 · voz | 00:02,800 | candidato · `matchedMemoryPairs = 5` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-03"></a>

### Día 03 — La invasión roja

*6 recursos · Propuesta 6 · publicado: 6 de 6 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day03.acierto01` | `locuciones/dia03-acierto01.mp3` | 03 · voz | 00:04,320 | candidato · `toggleRedOutfitItem` (1ª prenda) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day03.acierto02` | `locuciones/dia03-acierto02.mp3` | 03 · voz | 00:02,960 | candidato · `toggleRedOutfitItem` (2ª prenda) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day03.introduccion` | `locuciones/dia03-introduccion.mp3` | 03 · voz | 00:22,800 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day03.objeto` | `locuciones/dia03-objeto.mp3` | 03 · voz | 00:05,200 | candidato · `toggleRedOutfitItem` (objeto rojo) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | no hay paso de pose en el código |
| `voice.trasto.day03.regalo-encontrado` | `locuciones/dia03-regalo-encontrado.mp3` | 03 · voz | 00:07,120 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day03.superada` | `locuciones/dia03-superada.mp3` | 03 · voz | 00:09,520 | candidato · `isRedOutfitComplete` (3 marcas manuales) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-04"></a>

### Día 04 — El reno perdido

*8 recursos · Propuesta 8 · publicado: 8 de 8 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day04.establo-incompleto` | `locuciones/dia04-establo-incompleto.mp3` | 04 · voz | 00:03,600 | candidato · `isAtStable` con zanahorias pendientes | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day04.introduccion` | `locuciones/dia04-introduccion.mp3` | 04 · voz | 00:24,000 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day04.obstaculo` | `locuciones/dia04-obstaculo.mp3` | 04 · voz | 00:03,600 | candidato · `isMazeWall` (paso bloqueado) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day04.regalo-encontrado` | `locuciones/dia04-regalo-encontrado.mp3` | 04 · voz | 00:06,800 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day04.superada` | `locuciones/dia04-superada.mp3` | 04 · voz | 00:11,360 | candidato · `isReindeerMazeComplete` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day04.zanahoria01` | `locuciones/dia04-zanahoria01.mp3` | 04 · voz | 00:03,200 | candidato · `moveReindeer` (zanahoria 1) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day04.zanahoria02` | `locuciones/dia04-zanahoria02.mp3` | 04 · voz | 00:02,960 | candidato · `moveReindeer` (zanahoria 2) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day04.zanahoria03` | `locuciones/dia04-zanahoria03.mp3` | 04 · voz | 00:03,120 | candidato · `moveReindeer` (zanahoria 3) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-05"></a>

### Día 05 — Guerra de bolas de nieve

*8 recursos · Propuesta 8 · publicado: 8 de 8 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day05.acierto01` | `locuciones/dia05-acierto01.mp3` | 05 · voz | 00:02,800 | candidato · `recordSnowballThrow` (dentro) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day05.acierto02` | `locuciones/dia05-acierto02.mp3` | 05 · voz | 00:01,840 | candidato · `recordSnowballThrow` (dentro) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day05.error01` | `locuciones/dia05-error01.mp3` | 05 · voz | 00:02,800 | candidato · `recordSnowballThrow` (fuera) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day05.error02` | `locuciones/dia05-error02.mp3` | 05 · voz | 00:03,120 | candidato · `recordSnowballThrow` (fuera) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day05.introduccion` | `locuciones/dia05-introduccion.mp3` | 05 · voz | 00:25,760 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day05.regalo-encontrado` | `locuciones/dia05-regalo-encontrado.mp3` | 05 · voz | 00:05,760 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day05.repetir` | `locuciones/dia05-repetir.mp3` | 05 · voz | 00:07,200 | candidato · `resetSnowballRound` (ronda perdida) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day05.superada` | `locuciones/dia05-superada.mp3` | 05 · voz | 00:09,520 | candidato · `isSnowballRoundWon` (3 de 5) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-06"></a>

### Día 06 — Algo ha cambiado

*8 recursos · Propuesta 8 · publicado: 8 de 8 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day06.acierto01` | `locuciones/dia06-acierto01.mp3` | 06 · voz | 00:02,320 | candidato · `markSpotDifference` (encontrada) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day06.acierto02` | `locuciones/dia06-acierto02.mp3` | 06 · voz | 00:03,200 | candidato · `markSpotDifference` (encontrada) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day06.ayuda` | `locuciones/dia06-ayuda.mp3` | 06 · voz | 00:04,400 | candidato · `SpotDifferenceGame.revealZone` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day06.error01` | `locuciones/dia06-error01.mp3` | 06 · voz | 00:03,680 | candidato · `markSpotDifference` (fallo) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day06.introduccion` | `locuciones/dia06-introduccion.mp3` | 06 · voz | 00:22,000 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day06.regalo-encontrado` | `locuciones/dia06-regalo-encontrado.mp3` | 06 · voz | 00:06,000 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day06.superada` | `locuciones/dia06-superada.mp3` | 06 · voz | 00:11,200 | candidato · `isSpotDifferenceComplete` (7) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day06.ultima` | `locuciones/dia06-ultima.mp3` | 06 · voz | 00:03,440 | candidato · `foundSpotCount = 6` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-07"></a>

### Día 07 — El villancico disparatado

*10 recursos · Promoción operador 6 · Propuesta 4 · publicado: 10 de 10 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day07.cuenta-atras` | `locuciones/dia07-cuenta-atras.mp3` | 07 · voz | 00:03,360 | candidato · `karaokeCountdownValue` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | base instrumental sin configurar; letra tradicional «Arre borriquito» en pantalla (`KARAOKE_CONTENT_CONFIG.authorized = false`) |
| `voice.trasto.day07.estilo01` | `locuciones/dia07-estilo01.mp3` | 07 · voz | 00:02,240 | candidato · `activeKaraokeStyle` (estilo 1) | V1 · S | atenúa música a 0,25; una voz a la vez | Promoción operador | revisión dice «propuesta» y evidencia dice promoción; base instrumental sin configurar; letra tradicional «Arre borriquito» en pantalla (`KARAOKE_CONTENT_CONFIG.authorized = false`) |
| `voice.trasto.day07.estilo02` | `locuciones/dia07-estilo02.mp3` | 07 · voz | 00:02,800 | candidato · `activeKaraokeStyle` (estilo 2) | V1 · S | atenúa música a 0,25; una voz a la vez | Promoción operador | revisión dice «propuesta» y evidencia dice promoción; base instrumental sin configurar; letra tradicional «Arre borriquito» en pantalla (`KARAOKE_CONTENT_CONFIG.authorized = false`) |
| `voice.trasto.day07.estilo03` | `locuciones/dia07-estilo03.mp3` | 07 · voz | 00:03,040 | candidato · `activeKaraokeStyle` (estilo 3) | V1 · S | atenúa música a 0,25; una voz a la vez | Promoción operador | revisión dice «propuesta» y evidencia dice promoción; base instrumental sin configurar; letra tradicional «Arre borriquito» en pantalla (`KARAOKE_CONTENT_CONFIG.authorized = false`) |
| `voice.trasto.day07.estilo04` | `locuciones/dia07-estilo04.mp3` | 07 · voz | 00:05,600 | candidato · `activeKaraokeStyle` (estilo 4) | V1 · S | atenúa música a 0,25; una voz a la vez | Promoción operador | revisión dice «propuesta» y evidencia dice promoción; base instrumental sin configurar; letra tradicional «Arre borriquito» en pantalla (`KARAOKE_CONTENT_CONFIG.authorized = false`) |
| `voice.trasto.day07.estilo05` | `locuciones/dia07-estilo05.mp3` | 07 · voz | 00:04,960 | candidato · `activeKaraokeStyle` (estilo 5) | V1 · S | atenúa música a 0,25; una voz a la vez | Promoción operador | revisión dice «propuesta» y evidencia dice promoción; base instrumental sin configurar; letra tradicional «Arre borriquito» en pantalla (`KARAOKE_CONTENT_CONFIG.authorized = false`) |
| `voice.trasto.day07.estilo06` | `locuciones/dia07-estilo06.mp3` | 07 · voz | 00:04,640 | candidato · `activeKaraokeStyle` (estilo 6) | V1 · S | atenúa música a 0,25; una voz a la vez | Promoción operador | revisión dice «propuesta» y evidencia dice promoción; base instrumental sin configurar; letra tradicional «Arre borriquito» en pantalla (`KARAOKE_CONTENT_CONFIG.authorized = false`) |
| `voice.trasto.day07.introduccion` | `locuciones/dia07-introduccion.mp3` | 07 · voz | 00:23,040 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | base instrumental sin configurar; letra tradicional «Arre borriquito» en pantalla (`KARAOKE_CONTENT_CONFIG.authorized = false`) |
| `voice.trasto.day07.regalo-encontrado` | `locuciones/dia07-regalo-encontrado.mp3` | 07 · voz | 00:05,760 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | base instrumental sin configurar; letra tradicional «Arre borriquito» en pantalla (`KARAOKE_CONTENT_CONFIG.authorized = false`) |
| `voice.trasto.day07.superada` | `locuciones/dia07-superada.mp3` | 07 · voz | 00:11,600 | candidato · `isKaraokeComplete` (72 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | base instrumental sin configurar; letra tradicional «Arre borriquito» en pantalla (`KARAOKE_CONTENT_CONFIG.authorized = false`) |

<a id="dia-08"></a>

### Día 08 — La palabra destrozada

*7 recursos · Propuesta 7 · publicado: 7 de 7 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day08.acierto01` | `locuciones/dia08-acierto01.mp3` | 08 · voz | 00:03,120 | candidato · `isRoundSolved` (palabra) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day08.acierto02` | `locuciones/dia08-acierto02.mp3` | 08 · voz | 00:02,480 | candidato · `isRoundSolved` (palabra) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day08.ayuda` | `locuciones/dia08-ayuda.mp3` | 08 · voz | 00:05,040 | **sin mapeo funcional aprobado** | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | la imagen es la pista; no hay botón ni voz de ayuda |
| `voice.trasto.day08.error01` | `locuciones/dia08-error01.mp3` | 08 · voz | 00:04,480 | **sin mapeo funcional aprobado** | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | no existe comprobación incorrecta como evento |
| `voice.trasto.day08.introduccion` | `locuciones/dia08-introduccion.mp3` | 08 · voz | 00:20,800 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day08.regalo-encontrado` | `locuciones/dia08-regalo-encontrado.mp3` | 08 · voz | 00:07,200 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day08.superada` | `locuciones/dia08-superada.mp3` | 08 · voz | 00:10,800 | candidato · 3 palabras resueltas | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-09"></a>

### Día 09 — Los calcetines desaparejados

*8 recursos · Propuesta 8 · publicado: 8 de 8 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day09.acierto01` | `locuciones/dia09-acierto01.mp3` | 09 · voz | 00:02,720 | candidato · `selectSock` (pareja) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day09.diez-segundos` | `locuciones/dia09-diez-segundos.mp3` | 09 · voz | 00:02,800 | candidato · `tickCountdown` = 10 s | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day09.inicio` | `locuciones/dia09-inicio.mp3` | 09 · voz | 00:02,320 | candidato · `startCountdown` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day09.introduccion` | `locuciones/dia09-introduccion.mp3` | 09 · voz | 00:24,240 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day09.mitad` | `locuciones/dia09-mitad.mp3` | 09 · voz | 00:03,440 | candidato · `tickCountdown` = 30 s | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day09.regalo-encontrado` | `locuciones/dia09-regalo-encontrado.mp3` | 09 · voz | 00:08,640 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day09.superada` | `locuciones/dia09-superada.mp3` | 09 · voz | 00:08,240 | candidato · `isSockComplete` (5 parejas) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day09.tiempo` | `locuciones/dia09-tiempo.mp3` | 09 · voz | 00:05,360 | candidato · `tickCountdown` = 0 | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | la extensión de 30 s no está prevista en la locución |

<a id="dia-10"></a>

### Día 10 — La fábrica de adornos

*7 recursos · Propuesta 7 · publicado: 7 de 7 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day10.acierto01` | `locuciones/dia10-acierto01.mp3` | 10 · voz | 00:03,040 | candidato · `submitPatternChoice` (correcto) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day10.acierto02` | `locuciones/dia10-acierto02.mp3` | 10 · voz | 00:02,080 | candidato · `submitPatternChoice` (correcto) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day10.error01` | `locuciones/dia10-error01.mp3` | 10 · voz | 00:04,640 | candidato · `submitPatternChoice` (fallo) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day10.introduccion` | `locuciones/dia10-introduccion.mp3` | 10 · voz | 00:20,320 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day10.regalo-encontrado` | `locuciones/dia10-regalo-encontrado.mp3` | 10 · voz | 00:05,600 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day10.superada` | `locuciones/dia10-superada.mp3` | 10 · voz | 00:09,760 | candidato · `isPatternGameComplete` (5) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day10.ultima` | `locuciones/dia10-ultima.mp3` | 10 · voz | 00:03,040 | candidato · 4 patrones resueltos | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-11"></a>

### Día 11 — El retrato imposible

*11 recursos · Propuesta 11 · publicado: 11 de 11 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day11.introduccion` | `locuciones/dia11-introduccion.mp3` | 11 · voz | 00:25,360 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day11.paso01` | `locuciones/dia11-paso01.mp3` | 11 · voz | 00:03,920 | candidato · `currentGuidedDrawingStep` (+0 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | el manifiesto pide verificar duración y tiempo de dibujo |
| `voice.trasto.day11.paso02` | `locuciones/dia11-paso02.mp3` | 11 · voz | 00:04,560 | candidato · `currentGuidedDrawingStep` (+5 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | el manifiesto pide verificar duración y tiempo de dibujo |
| `voice.trasto.day11.paso03` | `locuciones/dia11-paso03.mp3` | 11 · voz | 00:04,400 | candidato · `currentGuidedDrawingStep` (+15 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | el manifiesto pide verificar duración y tiempo de dibujo |
| `voice.trasto.day11.paso04` | `locuciones/dia11-paso04.mp3` | 11 · voz | 00:04,400 | candidato · `currentGuidedDrawingStep` (+25 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | el manifiesto pide verificar duración y tiempo de dibujo |
| `voice.trasto.day11.paso05` | `locuciones/dia11-paso05.mp3` | 11 · voz | 00:03,920 | candidato · `currentGuidedDrawingStep` (+35 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | el manifiesto pide verificar duración y tiempo de dibujo |
| `voice.trasto.day11.paso06` | `locuciones/dia11-paso06.mp3` | 11 · voz | 00:05,280 | candidato · `currentGuidedDrawingStep` (+45 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | el manifiesto pide verificar duración y tiempo de dibujo |
| `voice.trasto.day11.paso07` | `locuciones/dia11-paso07.mp3` | 11 · voz | 00:03,680 | candidato · `currentGuidedDrawingStep` (+55 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | el manifiesto pide verificar duración y tiempo de dibujo |
| `voice.trasto.day11.paso08` | `locuciones/dia11-paso08.mp3` | 11 · voz | 00:04,240 | candidato · `currentGuidedDrawingStep` (+65 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | el manifiesto pide verificar duración y tiempo de dibujo |
| `voice.trasto.day11.regalo-encontrado` | `locuciones/dia11-regalo-encontrado.mp3` | 11 · voz | 00:05,360 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day11.superada` | `locuciones/dia11-superada.mp3` | 11 · voz | 00:12,720 | candidato · `finishGuidedDrawing` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-12"></a>

### Día 12 — Lluvia de regalos

*6 recursos · Propuesta 6 · publicado: 6 de 6 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day12.error01` | `locuciones/dia12-error01.mp3` | 12 · voz | 00:03,600 | candidato · `stepCatchGame` (regalo perdido) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day12.introduccion` | `locuciones/dia12-introduccion.mp3` | 12 · voz | 00:20,480 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day12.progreso05` | `locuciones/dia12-progreso05.mp3` | 12 · voz | 00:02,800 | candidato · `caught = 5` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day12.progreso10` | `locuciones/dia12-progreso10.mp3` | 12 · voz | 00:02,320 | candidato · `caught = 10` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day12.regalo-encontrado` | `locuciones/dia12-regalo-encontrado.mp3` | 12 · voz | 00:05,280 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day12.superada` | `locuciones/dia12-superada.mp3` | 12 · voz | 00:11,280 | candidato · `isCatchGameComplete` (15) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-13"></a>

### Día 13 — Prohibido reírse

*7 recursos · Propuesta 7 · publicado: 7 de 7 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day13.broma01` | `locuciones/dia13-broma01.mp3` | 13 · voz | 00:04,400 | **sin mapeo funcional aprobado** | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | las bromas son humanas; no existe evento de broma |
| `voice.trasto.day13.broma02` | `locuciones/dia13-broma02.mp3` | 13 · voz | 00:04,560 | **sin mapeo funcional aprobado** | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | las bromas son humanas; no existe evento de broma |
| `voice.trasto.day13.introduccion` | `locuciones/dia13-introduccion.mp3` | 13 · voz | 00:25,040 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day13.regalo-encontrado` | `locuciones/dia13-regalo-encontrado.mp3` | 13 · voz | 00:05,760 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day13.ronda01` | `locuciones/dia13-ronda01.mp3` | 13 · voz | 00:04,720 | candidato · `startNoLaughRound` (ronda 1) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day13.ronda02` | `locuciones/dia13-ronda02.mp3` | 13 · voz | 00:03,760 | candidato · `startNoLaughRound` (ronda 2) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day13.superada` | `locuciones/dia13-superada.mp3` | 13 · voz | 00:10,880 | candidato · `isNoLaughComplete` (2 rondas) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-14"></a>

### Día 14 — El cofre matemático

*8 recursos · Propuesta 8 · publicado: 8 de 8 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day14.ayuda01` | `locuciones/dia14-ayuda01.mp3` | 14 · voz | 00:04,560 | candidato · `requestMathAid` (nivel 1) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day14.ayuda02` | `locuciones/dia14-ayuda02.mp3` | 14 · voz | 00:04,000 | candidato · `requestMathAid` (nivel 2) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day14.codigo-error` | `locuciones/dia14-codigo-error.mp3` | 14 · voz | 00:05,680 | candidato · `submitMathCode = wrong` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day14.introduccion` | `locuciones/dia14-introduccion.mp3` | 14 · voz | 00:21,360 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day14.regalo-encontrado` | `locuciones/dia14-regalo-encontrado.mp3` | 14 · voz | 00:07,360 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day14.superada` | `locuciones/dia14-superada.mp3` | 14 · voz | 00:08,960 | candidato · `submitMathCode = unlocked` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day14.valor-correcto` | `locuciones/dia14-valor-correcto.mp3` | 14 · voz | 00:03,920 | candidato · `submitHiddenValue` (correcto) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day14.valor-error` | `locuciones/dia14-valor-error.mp3` | 14 · voz | 00:05,440 | candidato · `submitHiddenValue` (fallo) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-15"></a>

### Día 15 — Manos de duende

*7 recursos · Propuesta 7 · publicado: 7 de 7 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day15.diez-segundos` | `locuciones/dia15-diez-segundos.mp3` | 15 · voz | 00:02,640 | candidato · `tickCountdown` = 10 s | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day15.inicio` | `locuciones/dia15-inicio.mp3` | 15 · voz | 00:02,320 | candidato · `startCountdown` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day15.introduccion` | `locuciones/dia15-introduccion.mp3` | 15 · voz | 00:22,000 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day15.mitad` | `locuciones/dia15-mitad.mp3` | 15 · voz | 00:04,000 | candidato · `tickCountdown` = 30 s | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day15.regalo-encontrado` | `locuciones/dia15-regalo-encontrado.mp3` | 15 · voz | 00:05,680 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day15.superada` | `locuciones/dia15-superada.mp3` | 15 · voz | 00:09,040 | candidato · `confirmCupPyramid` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day15.tiempo` | `locuciones/dia15-tiempo.mp3` | 15 · voz | 00:06,800 | candidato · `tickCountdown` = 0 | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | la extensión de 30 s no está prevista en la locución |

<a id="dia-16"></a>

### Día 16 — El cuadro roto

*5 recursos · Propuesta 5 · publicado: 5 de 5 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day16.acierto01` | `locuciones/dia16-acierto01.mp3` | 16 · voz | 00:02,080 | candidato · `countCorrectJigsawPieces` sube | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day16.ayuda` | `locuciones/dia16-ayuda.mp3` | 16 · voz | 00:05,600 | candidato · `JigsawGame` «Ver modelo» | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day16.introduccion` | `locuciones/dia16-introduccion.mp3` | 16 · voz | 00:18,880 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day16.regalo-encontrado` | `locuciones/dia16-regalo-encontrado.mp3` | 16 · voz | 00:05,440 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day16.superada` | `locuciones/dia16-superada.mp3` | 16 · voz | 00:09,840 | candidato · `isJigsawSolved` (9 piezas) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-17"></a>

### Día 17 — El duende silencioso

*5 recursos · Propuesta 5 · publicado: 5 de 5 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day17.acierto01` | `locuciones/dia17-acierto01.mp3` | 17 · voz | 00:02,960 | candidato · `confirmCharadeHit` (1º) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day17.acierto02` | `locuciones/dia17-acierto02.mp3` | 17 · voz | 00:02,320 | candidato · `confirmCharadeHit` (2º) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day17.introduccion` | `locuciones/dia17-introduccion.mp3` | 17 · voz | 00:21,120 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day17.regalo-encontrado` | `locuciones/dia17-regalo-encontrado.mp3` | 17 · voz | 00:07,040 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day17.superada` | `locuciones/dia17-superada.mp3` | 17 · voz | 00:08,960 | candidato · `isCharadesComplete` (3 rondas) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-18"></a>

### Día 18 — Las campanas mágicas

*7 recursos · Propuesta 7 · publicado: 7 de 7 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day18.acierto01` | `locuciones/dia18-acierto01.mp3` | 18 · voz | 00:02,960 | candidato · `pressSimonBell` (ronda correcta) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day18.error01` | `locuciones/dia18-error01.mp3` | 18 · voz | 00:03,920 | candidato · `pressSimonBell` (fallo) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day18.introduccion` | `locuciones/dia18-introduccion.mp3` | 18 · voz | 00:20,080 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day18.regalo-encontrado` | `locuciones/dia18-regalo-encontrado.mp3` | 18 · voz | 00:06,080 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day18.superada` | `locuciones/dia18-superada.mp3` | 18 · voz | 00:08,960 | candidato · `isSimonComplete` (5 rondas) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day18.turno` | `locuciones/dia18-turno.mp3` | 18 · voz | 00:01,040 | candidato · `beginSimonInput` (fin de reproducción) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day18.ultima` | `locuciones/dia18-ultima.mp3` | 18 · voz | 00:02,720 | candidato · `progress.round = 4` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-19"></a>

### Día 19 — El taller desordenado

*8 recursos · Propuesta 8 · publicado: 8 de 8 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day19.acierto01` | `locuciones/dia19-acierto01.mp3` | 19 · voz | 00:02,960 | candidato · `markHiddenObject` (encontrado) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day19.acierto02` | `locuciones/dia19-acierto02.mp3` | 19 · voz | 00:02,640 | candidato · `markHiddenObject` (encontrado) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day19.ayuda` | `locuciones/dia19-ayuda.mp3` | 19 · voz | 00:03,520 | candidato · `HiddenObjectsGame` «Ayuda de zona» | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day19.error01` | `locuciones/dia19-error01.mp3` | 19 · voz | 00:03,200 | candidato · `markHiddenObject` (fallo) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day19.introduccion` | `locuciones/dia19-introduccion.mp3` | 19 · voz | 00:23,920 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day19.regalo-encontrado` | `locuciones/dia19-regalo-encontrado.mp3` | 19 · voz | 00:05,200 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day19.superada` | `locuciones/dia19-superada.mp3` | 19 · voz | 00:09,920 | candidato · `isHiddenObjectsComplete` (6) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day19.ultima` | `locuciones/dia19-ultima.mp3` | 19 · voz | 00:03,600 | candidato · `foundHiddenObjectCount = 5` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-20"></a>

### Día 20 — El saco misterioso

*6 recursos · Propuesta 6 · publicado: 6 de 6 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day20.acierto01` | `locuciones/dia20-acierto01.mp3` | 20 · voz | 00:03,520 | candidato · `toggleTouchBagHit` (1º) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day20.acierto02` | `locuciones/dia20-acierto02.mp3` | 20 · voz | 00:03,040 | candidato · `toggleTouchBagHit` (2º) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day20.ayuda` | `locuciones/dia20-ayuda.mp3` | 20 · voz | 00:05,440 | **sin mapeo funcional aprobado** | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | no hay botón de pista ni reintento en el juego |
| `voice.trasto.day20.introduccion` | `locuciones/dia20-introduccion.mp3` | 20 · voz | 00:19,200 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day20.regalo-encontrado` | `locuciones/dia20-regalo-encontrado.mp3` | 20 · voz | 00:05,520 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day20.superada` | `locuciones/dia20-superada.mp3` | 20 · voz | 00:09,920 | candidato · `isTouchBagComplete` (3) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-21"></a>

### Día 21 — El muñeco de nieve despistado

*10 recursos · Propuesta 10 · publicado: 10 de 10 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day21.error01` | `locuciones/dia21-error01.mp3` | 21 · voz | 00:02,960 | candidato · `chooseSnowmanOption` (fallo) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day21.error02` | `locuciones/dia21-error02.mp3` | 21 · voz | 00:04,400 | candidato · `chooseSnowmanOption` (fallo) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day21.fase01` | `locuciones/dia21-fase01.mp3` | 21 · voz | 00:04,000 | candidato · `startSnowmanBuilding` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day21.fase02` | `locuciones/dia21-fase02.mp3` | 21 · voz | 00:02,720 | candidato · `currentSnowmanPhase` (sombrero) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day21.fase03` | `locuciones/dia21-fase03.mp3` | 21 · voz | 00:03,920 | candidato · `currentSnowmanPhase` (nariz) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day21.fase04` | `locuciones/dia21-fase04.mp3` | 21 · voz | 00:03,760 | candidato · `currentSnowmanPhase` (bufanda) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day21.introduccion` | `locuciones/dia21-introduccion.mp3` | 21 · voz | 00:23,600 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day21.observar` | `locuciones/dia21-observar.mp3` | 21 · voz | 00:02,400 | candidato · fase `observing` (15 s) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day21.regalo-encontrado` | `locuciones/dia21-regalo-encontrado.mp3` | 21 · voz | 00:05,840 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day21.superada` | `locuciones/dia21-superada.mp3` | 21 · voz | 00:11,120 | candidato · `isSnowmanComplete` (4 fases) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-22"></a>

### Día 22 — El idioma secreto de los duendes

*7 recursos · Propuesta 7 · publicado: 7 de 7 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day22.acierto01` | `locuciones/dia22-acierto01.mp3` | 22 · voz | 00:03,680 | candidato · `submitCipherWord` (correcto) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day22.acierto02` | `locuciones/dia22-acierto02.mp3` | 22 · voz | 00:03,120 | candidato · `submitCipherWord` (correcto) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day22.ayuda` | `locuciones/dia22-ayuda.mp3` | 22 · voz | 00:06,560 | **sin mapeo funcional aprobado** | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | la tabla de símbolos está siempre visible; no hay ayuda |
| `voice.trasto.day22.error01` | `locuciones/dia22-error01.mp3` | 22 · voz | 00:04,800 | candidato · `submitCipherWord` (fallo) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day22.introduccion` | `locuciones/dia22-introduccion.mp3` | 22 · voz | 00:21,200 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day22.regalo-encontrado` | `locuciones/dia22-regalo-encontrado.mp3` | 22 · voz | 00:05,520 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day22.superada` | `locuciones/dia22-superada.mp3` | 22 · voz | 00:10,800 | candidato · `isCipherComplete` (3 palabras) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-23"></a>

### Día 23 — Una sorpresa para Trasto

*6 recursos · Propuesta 6 · publicado: 6 de 6 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day23.carta` | `locuciones/dia23-carta.mp3` | 23 · voz | 00:05,360 | candidato · `selectCraftSurprise` (letter) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day23.dibujo` | `locuciones/dia23-dibujo.mp3` | 23 · voz | 00:05,520 | candidato · `selectCraftSurprise` (drawing) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day23.introduccion` | `locuciones/dia23-introduccion.mp3` | 23 · voz | 00:24,000 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day23.manualidad` | `locuciones/dia23-manualidad.mp3` | 23 · voz | 00:06,000 | candidato · `selectCraftSurprise` (craft) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day23.regalo-encontrado` | `locuciones/dia23-regalo-encontrado.mp3` | 23 · voz | 00:08,400 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day23.superada` | `locuciones/dia23-superada.mp3` | 23 · voz | 00:16,640 | candidato · `isCraftSurpriseComplete` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-24"></a>

### Día 24 — La última gran misión

*18 recursos · Propuesta 18 · publicado: 18 de 18 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento (no aprobado) | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day24.conjuro` | `locuciones/dia24-conjuro.mp3` | 24 · voz | 00:10,320 | candidato · `submitMagicPhrase` (correcto) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.despegue` | `locuciones/dia24-despegue.mp3` | 24 · voz | 00:08,080 | candidato · `isFinalMissionComplete` (3 cristales) | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.inteligencia-error` | `locuciones/dia24-inteligencia-error.mp3` | 24 · voz | 00:04,000 | candidato · ronda `intelligence` fallida | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.inteligencia-inicio` | `locuciones/dia24-inteligencia-inicio.mp3` | 24 · voz | 00:13,840 | candidato · `currentFinalCrystal = intelligence` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.inteligencia-ok` | `locuciones/dia24-inteligencia-ok.mp3` | 24 · voz | 00:04,800 | candidato · `completeFinalCrystal(intelligence)` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.inteligencia-valor` | `locuciones/dia24-inteligencia-valor.mp3` | 24 · voz | 00:05,200 | candidato · `submitFinalIntelHiddenValue` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.introduccion` | `locuciones/dia24-introduccion.mp3` | 24 · voz | 00:21,280 | candidato · `handleOpenDay` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.magia-error` | `locuciones/dia24-magia-error.mp3` | 24 · voz | 00:05,040 | candidato · ronda `magic` fallida | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.magia-inicio` | `locuciones/dia24-magia-inicio.mp3` | 24 · voz | 00:12,560 | candidato · `currentFinalCrystal = magic` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.magia-ok` | `locuciones/dia24-magia-ok.mp3` | 24 · voz | 00:04,320 | candidato · `completeFinalCrystal(magic)` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.memoria-error` | `locuciones/dia24-memoria-error.mp3` | 24 · voz | 00:05,120 | candidato · ronda `memory` fallida | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.memoria-inicio` | `locuciones/dia24-memoria-inicio.mp3` | 24 · voz | 00:13,760 | candidato · `currentFinalCrystal = memory` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.memoria-ok` | `locuciones/dia24-memoria-ok.mp3` | 24 · voz | 00:04,320 | candidato · `completeFinalCrystal(memory)` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.memoria-ronda` | `locuciones/dia24-memoria-ronda.mp3` | 24 · voz | 00:02,960 | candidato · ronda de campanas superada | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.memoria-turno` | `locuciones/dia24-memoria-turno.mp3` | 24 · voz | 00:01,040 | candidato · fin de reproducción de campanas | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |
| `voice.trasto.day24.regalo-encontrado-completo` | `locuciones/dia24-regalo-encontrado-completo.mp3` | 24 · voz | 00:22,480 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | dos variantes para el mismo evento; falta regla de selección |
| `voice.trasto.day24.regalo-encontrado` | `locuciones/dia24-regalo-encontrado.mp3` | 24 · voz | 00:14,160 | candidato · `onConfirmGift` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | dos variantes para el mismo evento; falta regla de selección |
| `voice.trasto.day24.superada` | `locuciones/dia24-superada.mp3` | 24 · voz | 00:18,560 | candidato · `isFinalMissionComplete` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | — |

<a id="dia-25"></a>

### Día 25 — Especial digital (sobre mágico y despedida)

*4 locuciones · implementación local: 4 de 4 · publicado: 4 de 4 · publicación: incluida por decisión del propietario*

| `asset_key` | Archivo | Día/cat | Duración | Evento local | Condiciones | Cruce audio | Aprobación | Discrepancia |
|---|---|---|---|---|---|---|---|---|
| `voice.trasto.day25.despedida-sin-foto` | `locuciones/dia25-despedida-sin-foto.mp3` | 25 · voz | 00:16,240 | `special.farewell-no-photo` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | Implementado local solo en el especial del día 25; publicación pendiente |
| `voice.trasto.day25.foto-recibida` | `locuciones/dia25-foto-recibida.mp3` | 25 · voz | 00:24,480 | `special.photo-received` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | Implementado local solo en el especial del día 25; publicación pendiente |
| `voice.trasto.day25.pedir-foto` | `locuciones/dia25-pedir-foto.mp3` | 25 · voz | 00:08,400 | `special.photo-request` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | Implementado local solo en el especial del día 25; publicación pendiente |
| `voice.trasto.day25.saludo` | `locuciones/dia25-saludo.mp3` | 25 · voz | 00:10,720 | `special.greeting` | V1 · S | atenúa música a 0,25; una voz a la vez | Propuesta | Implementado local solo en el especial del día 25; publicación pendiente |

El sobre mágico (`effect.envelope`) y la música final (`music.finale`) se documentan en el bloque común; el especial los resuelve con `special.envelope` y `special.finale-music`, publicados en producción.

## 9. Fuentes y fecha

| Fuente | Uso |
|---|---|
| Paquete privado de revisión → `manifest.json` | 236 recursos, duraciones, hashes, aprobación y notas. Verificado por recálculo; no se publica. |
| Paquete privado de revisión → `README.md` | Finalidad del paquete, límites y exclusiones; no se publica. |
| `PROJECT_SPECT.md` | Requisitos de audio por misión, días 1–24 y criterios de licencia. |
| `docs/AUDIO.md` | Catálogo actual, reglas del manager, ducking, ámbitos y modos de fallo. |
| `docs/TECHNICAL_DECISIONS.md` | Estado declarado: narración y música finales pendientes. |
| `src/domain/audioCatalog.ts` | 12 ids sintéticos de respaldo; ninguno `kind: 'file'`. |
| `src/domain/publishedAudioAssets.ts` | Catálogo de los 236 MP3 publicados con ruta y duración. |
| `src/domain/missions.ts`, `src/domain/games/*.ts` | Eventos reales de misión citados como `candidato`. |
| `src/App.tsx` | Eventos de audio del shell y momentos en que se ejecutan. |
| `src/domain/audioPackBoundary.ts` | Autoridad local: 19 sin evento, slots, resolución específica > común y los seis momentos exactos del día 25. |
| `src/audio/audioPackBridge.ts` | Puente publicado con fallback sintético si falta una clave. |
| `scripts/verify-pages-build.mjs` | Verifica 236 MP3 en `dist/`, URLs y ausencia de archivos privados. |
| `src/domain/calendar.ts` | Temporada 1–24 de diciembre. |

Documento actualizado el **2026-11-30** a partir del manifiesto
`generated_at = 2026-11-29T16:35:26Z`. Los 236 MP3 se publicaron en
`public/assets/audio/final/`; el ZIP, el manifiesto, el README y los hashes no se
publicaron. La revisión contractual de la procedencia sigue pendiente.

## Checklist de revisión

- [x] D2–D13 resueltas para la integración publicada.
- [x] B1–B11 publicados por decisión del propietario.
- [x] 236 MP3 en `public/assets/audio/final/` con rutas Pages-safe y duraciones verificadas.
- [x] ZIP, manifiesto, README, hashes y datos privados fuera de Git y de `public/`.
- [x] Política de música por superficie aplicada (`music.ambient`, `music.mission`, `music.mystery`, `music.celebration`, `music.dance`, `music.finale`).
- [x] Regla de precedencia de locuciones comunes aplicada (específica primero).
- [x] 7 recursos sin evento catalogados y publicados sin inventar eventos.
- [ ] D1: revisión contractual/licencia de la procedencia de ElevenLabs.
- [ ] QA real de dispositivos, altavoces, autoplay y suspensión.
