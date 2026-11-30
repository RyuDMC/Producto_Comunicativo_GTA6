# El pulso del hype — dashboard

Verificador de cifras de GTA 6 para la comunidad hispanohablante. Sitio estático con Google Tag Manager (medición agregada, sin cookies publicitarias), **17 afirmaciones** y **corte al 27/11/2026**.

Cada fila tiene valor, estado (semáforo), fuente, fecha de consulta y una frase explícita sobre **qué no prueba**.

## Ver en local

El dashboard funciona sin servidor: abrí `index.html` directamente. Los datos viajan en `data/bundle.js`.

Para probar con rutas normales:

```bash
python3 -m http.server 8000
# http://localhost:8000
```

## Estructura

```text
dashboard/
+-- index.html          # estructura y copy
+-- styles.css          # sistema visual responsive
+-- app.js              # gráficos SVG, filtros, citas, share
+-- data/
|   +-- bundle.js       # datos embebidos (generado)
|   +-- claims.json     # 17 afirmaciones
|   +-- pageviews.csv   # Wikipedia EN+ES, 2.838 filas (hasta 26/11)
|   +-- youtube.json    # 5 videos oficiales
|   +-- ttwo.csv        # 50 días de cotización
|   +-- meta.json       # corte, método, URL
+-- assets/
|   +-- og-image.png    # 1200x630
|   +-- qr.png/.svg     # se generan al fijar la URL
+-- README.md
```

## Regenerar datos

Desde la raíz del proyecto:

```bash
python3 tools/build_dashboard_data.py
```

Lee `data/CANONICAL_TABLE.md` y regenera JSON/CSV + `data/bundle.js`. Si cambiás una cifra, primero corregí la tabla canónica y después reconstruí.

## Publicar en GitHub Pages

Este repositorio publica **solo el contenido de `dashboard/`** en:

**https://ryudmc.github.io/Producto_Comunicativo_GTA6/**

- `index.html` está en la raíz del repo.
- `.nojekyll` evita que Pages procese el sitio con Jekyll.
- Pages se configura en **Settings → Pages → Deploy from a branch → `main` / root**.
- Cada push a `main` redeploya el sitio.

Para actualizar datos:

1. Reconstruir `data/bundle.js` desde `data/CANONICAL_TABLE.md`.
2. Reemplazar `data/` y `assets/` si cambió el QR.
3. Hacer commit y push a `main`.

La URL ya está fijada en `index.html` y `data/meta.json`. El QR apunta a la misma URL con UTM de infografía.

## Reglas editoriales

- Sin fuente pública con fecha, no hay fila.
- Un leak no es evidencia.
- `32,5 M` es pre-lanzamiento; `US$3,79 mil millones` es estimación de la compañía, no ingreso auditado.
- `+39 M` es PS5, no ventas ni Xbox/PC.
- Metacritic es un agregador que cambia; el snapshot es del 27/11/2026 (161 reseñas generales; 14 en Xbox; el encabezado muestra 155).
- Google Trends devolvió HTTP 429. No se inventó una serie.

## QA mínimo

- [ ] 17 filas visibles y filtros devuelven lo esperado.
- [ ] Búsqueda sin resultados muestra estado vacío.
- [ ] Acordeón abre/cierra y “copiar cita” funciona (o muestra fallback).
- [ ] Gráfico responde a teclado y tooltip.
- [ ] Sin overflow horizontal a 360 px.
- [ ] Contraste y foco visibles.
- [ ] URL final y QR probados.

## Créditos

Datos: Wikimedia REST API, YouTube (snapshot público), Take-Two 8-K (SEC), Sony/PlayStation Blog, Metacritic, Polygon, StockAnalysis. Metodología completa dentro del dashboard, sección **Cómo se verifica**.
