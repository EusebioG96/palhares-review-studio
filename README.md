# Palhares Review Studio

Herramienta web, en portugués de Brasil (con botón para pasarla a inglés), para que Palhares Academy venda análisis de partidas en Metafy a partir del archivo `.manalab` del comprador.

Flujo: el comprador exporta el match desde ManaLab y lo manda en el pedido de Metafy. Palhares suelta el `.manalab` en la web, escribe el análisis y descarga el PDF. Después lo adjunta al pedido.

## Qué hace

- **Lee el `.manalab` real** (formato `manalab-partidas`, gzip + JSON). Saca el mazo, el arquetipo rival, el evento, el formato y la plataforma, y de cada partida:
  - quién empieza, el resultado y los turnos;
  - todas las manos (las devueltas, la que se queda y las cartas que van al fondo);
  - el banquillo que entra y sale antes de cada partida;
  - las cartas vistas del rival;
  - la lista y el banquillo, y las notas del jugador si las hay;
  - la repetición paso a paso, la misma que reconstruye ManaLab (un paso por evento, con la mesa de cada paso).
- **Editor en 7 apartados**:
  - Pedido: comprador, número de pedido de Metafy, su pregunta e idioma del informe.
  - Veredicto: nota de la A a la D, frase de portada, resumen, respuesta a la pregunta y 3 conclusiones.
  - Mulligans: el veredicto y un comentario por partida.
  - Repetición y momentos clave: lleva el **visor de repeticiones de ManaLab** (mesa con los dos tableros y la pila, vidas, línea de tiempo con la gráfica de vida, momentos destacados, «Lo que pasó», vista de resumen, carta grande al pasar el ratón, reproducción automática y teclas ← →). Con «Marcar como momento-chave» se guarda el paso que se ve: la herramienta rellena el evento y guarda la mesa justo de ese paso, que sale en el PDF. Palhares pone la nota estilo ajedrez (!!, !, ?!, ?, ??) y la mejor línea, y puede añadir una imagen. «Ver no replay» vuelve a ese paso.
  - Las imágenes de las cartas del visor vienen de Scryfall; sin conexión se ven cartas dibujadas con su nombre.
  - Los análisis guardados antes de que existiera el visor siguen abriéndose con la repetición en texto; para ver el visor hay que cargar de nuevo el `.manalab`.
  - Banquillo, con un comentario.
  - Plan de acción, con hasta 3 prioridades.
  - Lo que hizo bien y nota final firmada.
- **PDF A4** en inglés, portugués de Brasil o español. Los textos fijos van traducidos y lo que escribe Palhares sale tal cual. Las páginas se reparten solas si el texto no cabe.
- **Dos formas de sacar el PDF**: «Download PDF» lo descarga directamente, como imagen por página. «Print or save as PDF» abre la impresión del navegador y saca un PDF con texto seleccionable.
- **Varios pedidos**: cada análisis se guarda solo en ese navegador, con su estado (en curso, listo o entregado) y su fecha límite. Avisa si un `.manalab` ya tiene un análisis abierto.
- **Copia de seguridad**: con «Back up reviews» se guarda un archivo y con «Restore backup» se recupera, por ejemplo para cambiar de ordenador.
- **Enlace a Metafy en el PDF**: el recuadro final lleva el enlace del perfil de Palhares con `utm_source=Manalab`, y se puede pulsar en los dos tipos de PDF.
- **Mensaje de entrega** listo para pegar en Metafy, en el idioma del informe.

Privacidad: nada sale del navegador. No hay servidor, cuentas ni analítica.

## Lo único que falta: los archivos multimedia

Van en la carpeta `assets/` (detalle en `assets/LEEME.txt`):

| Archivo | Qué es |
| --- | --- |
| `logo-academy.png` | Logotipo de Palhares Academy, PNG transparente |
| `logo-manalab.png` | Símbolo de ManaLab, PNG transparente |
| `signature.png` | Firma de Palhares, PNG transparente |
| `favicon.png` | Icono de la pestaña, 64×64 |

Sin ellos la herramienta funciona igual: pone «PA» donde va el logo y no pone firma.

## Ajustes (`js/config.js`)

Idioma de las pantallas (`uiLanguage`, por defecto `pt`), nombre de la academia, coach, enlace de Metafy (`https://metafy.gg/@pcpalhares`), idioma por defecto, recuadro «Book a session» y código de descuento por defecto, días de entrega y nombres de los archivos multimedia.

## Publicarla (GitHub Pages)

Es una web estática: no necesita compilar nada.

1. Crear un repositorio (por ejemplo `EusebioG96/palhares-review-studio`) y subir el contenido de esta carpeta tal cual, con `index.html` en la raíz.
2. En el repositorio: Settings › Pages › Source: *Deploy from a branch*, rama `main`, carpeta `/ (root)`.
3. La dirección queda en `https://eusebiog96.github.io/palhares-review-studio/`. Esa es la que se le pasa a Palhares.

La página lleva `noindex` para que no salga en buscadores. Como los datos se guardan en el navegador de Palhares, la dirección pública no da acceso a sus análisis.

Para probarla en local, sirve abrir `index.html` con un servidor sencillo: `python -m http.server` en esta carpeta, y después `http://localhost:8000`.

## Archivos

```
index.html          la página
css/app.css         aspecto de la web (línea visual de ManaLab)
css/pdf.css         aspecto del PDF
css/replay.css      aspecto del visor de repeticiones (el de ManaLab, acotado a .mlrep)
js/config.js        ajustes
js/i18n.js          textos fijos del PDF y del mensaje de entrega (EN, PT-BR, ES)
js/ui-i18n.js       textos de las pantallas de la herramienta (PT-BR y EN)
js/manalab.js       lector del .manalab y traducción de la repetición
js/replay-data.js   reconstrucción de los pasos de la repetición (copia en JS de la de ManaLab)
js/replay-view.js   el visor de repeticiones
js/pdf.js           montaje de las páginas y del PDF
js/app.js           la aplicación
vendor/             jsPDF 2.5.1 y html2canvas 1.4.1 (licencia MIT), en local
assets/             archivos multimedia y símbolos de maná
```

## Límites conocidos

- La repetición la escribe ManaLab en español y la herramienta la traduce con patrones. Si una versión nueva de ManaLab añade un tipo de línea, sale sin traducir hasta que se añada a `js/manalab.js`.
- El visor y `js/replay-data.js` son una copia del de ManaLab 3.1.2. Si ManaLab cambia cómo guarda los eventos, hay que portar el cambio aquí.
- El portugués y el español de los textos fijos no los ha revisado un nativo.
- Los análisis se guardan solo en el navegador donde se hacen. Si se borran los datos del navegador, se pierden: hay que usar la copia de seguridad.
- Hace falta un navegador actual: Chrome, Edge, Firefox o Safari 16.4 o posterior.
