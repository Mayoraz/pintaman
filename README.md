# Turno de barra

Juego de navegador de Cerveza Träctor: un turno de tres minutos atendiendo el bar.

- `index.html`: el juego completo, sin paso de compilación.
- `api/scores.js`: función de Vercel que guarda y devuelve el ranking compartido.

## Publicar

Vercel lo publica solo con cada cambio en la rama `main`. Framework Preset "Other", sin comando de build.

## Ranking compartido

Usa Vercel Blob. En el proyecto de Vercel: Storage → Create Database → Blob, y conectarlo a este proyecto.
Con eso Vercel agrega solo las credenciales que la función necesita.

Si el almacenamiento no está conectado, o el ranking no responde, el juego sigue funcionando
y guarda los puntajes en cada dispositivo.

Cada puntaje es un archivo propio dentro de `s/`, con los datos en el nombre, para que dos jugadores
que terminan a la vez no se pisen.

## Probar en la computadora

Abrir `index.html` en el navegador. Sin Vercel no hay ranking compartido, solo el del dispositivo.
