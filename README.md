# Pasapalabra de la cena

Dos grupos, cada uno con su rosco, jugando desde el móvil.

## Cómo se juega
1. Un administrador abre la web y pulsa **Crear sala**.
2. El segundo administrador escanea **Enlace 2.º admin** (no lo enseñes: muestra las respuestas).
3. Los jugadores escanean **QR jugadores**, ponen su nombre y eligen grupo. Uno por grupo pulsa **Responder yo por el grupo**.
4. El administrador pulsa **Empezar partida** y luego **▶ Empieza Grupo…** en cada turno.
5. El grupo juega hasta que falla o dice pasapalabra. Los demás del grupo mandan sugerencias al responsable.

Si la respuesta escrita coincide, se da por buena sola; si no, decide el administrador.

## Preguntas
Están en `preguntas.js`. Las actuales son de prueba. Ojo: si el repositorio es público, las respuestas se pueden leer.

## Publicar en GitHub Pages
En el repositorio: **Settings → Pages → Deploy from a branch → main / (root) → Save**.

## Limitaciones
Los móviles se comunican por servidores públicos de mensajes (MQTT): hace falta internet.
El móvil del administrador que lleva la partida conviene que tenga la pantalla encendida; si se apaga, el otro toma el relevo en unos segundos.
