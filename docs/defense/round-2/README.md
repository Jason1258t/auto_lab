# AutoLab presentation materials

Open [index.html](index.html) locally. Keep the three asset folders beside it.
Use the arrow keys to move between images. Click an image for full screen.
Open the original in its own tab to zoom. No server or network is needed.

- [Architecture](architecture/) has six manually laid out diagrams. Each
  scene has an editable Excalidraw file and an SVG preview. Labels and
  boxes are grouped. Move the arrows separately when changing the layout.
- [ER views](er/) are the original eight SVGs from the AutoLab study
  pages in the local knowledge base. Each shows selected fields and
  relationships. For the full schema see [ER](../../../er_diagram.md).
- [Screens](screens/) show a local React build served by FastAPI with
  sample data in isolated PostgreSQL. The names, tasks, times and URLs
  are examples. No model or external search service produced these records.

The [presentation](AutoLab.pdf) has 35 slides with [speaker notes](Notes.md). A short route is 1–2, 4, 6–7,
9–11, 17, 20, 22–27 and 30. Slides 31–35 cover extra questions.
Slides 25–28 explain index choices. Slides 34–35 list all 16 explicit
indexes and the queries they support.
For a database demonstration use [the isolated runner](../../database/README.md).
The SQL example uses a smaller fixture with one file. The interface example
uses two sample pages.
