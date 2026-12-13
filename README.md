# Pasapalabra de la cena

Dos grupos, cada uno con su rosco, jugando desde el móvil.

## Cómo se juega
1. Un administrador abre la web **con `?admin` al final** (https://albergcbioinf.github.io/BioITQuizz/?admin) y pulsa **Crear sala**. Sin `?admin` la web no deja crear salas.
2. El segundo administrador escanea **Enlace 2.º admin** (no lo enseñes: muestra las respuestas).
3. Los jugadores escanean **QR jugadores**, ponen su nombre y eligen grupo y papel: **Ser el portavoz** (envía la respuesta) o **Proponer respuestas**. El administrador también puede elegir el portavoz desde la preparación.
4. El administrador pulsa **Empezar partida** y luego **▶ Empieza Grupo…** en cada turno.
5. El portavoz escribe la respuesta y se corrige sola (da igual mayúsculas y tildes). Si acierta, sigue con la siguiente letra. Si falla o dice pasapalabra, se para su reloj y a los 4 segundos arranca el del otro grupo. Los demás del grupo le mandan propuestas.

Si la corrección automática se equivoca (una errata, un sinónimo), el administrador pulsa **Deshacer** y marca ✓ o ✗ a mano.

## Preguntas
Están al principio de `index.html` (const ROSCOS). Las actuales son de prueba. Ojo: si el repositorio es público, las respuestas se pueden leer.

## Publicar en GitHub Pages
En el repositorio: **Settings → Pages → Deploy from a branch → main / (root) → Save**.

## Limitaciones
Los móviles se comunican por servidores públicos de mensajes (MQTT): hace falta internet.
El móvil del administrador que lleva la partida conviene que tenga la pantalla encendida; si se apaga, el otro toma el relevo en unos segundos.
