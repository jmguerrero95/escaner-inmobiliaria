# WordPress Plugin · INMO3D Viewer Embed

Plugin completo y sin dependencias de build para integrar Gemelos Digitales 3D en WordPress cuidando **Core Web Vitals / SEO**.

## Características incluidas
1. **Panel de Ajustes (`Ajustes → INMO3D Visor 3D`)**: URL de la plataforma, **API Key** de la inmobiliaria, altura por defecto y toggle de Portada Lazy Load.
2. **Portada Lazy Load (Click-to-Load Facade)**: muestra una portada ultraligera con botón **"▶ Explorar Tour 3D"** y solo monta el `<iframe>` cuando el usuario hace clic (0 KB de WebGL/3D en la carga inicial SEO).
3. **Shortcode**:
   ```text
   [inmo3d_tour slug="mi-propiedad" title="Ático Luminoso" poster="https://.../portada.jpg" height="600px" lazy="true"]
   ```
4. **Bloque nativo de Gutenberg**: `INMO3D Tour 3D` (`inmo3d/tour-viewer`) con controles visuales en el inspector lateral.
5. **Widget nativo de Elementor**: `INMO3D Tour 3D` registrado automáticamente cuando Elementor está activo.

## Seguridad CSP
Añade el dominio de tu sitio WordPress en **Panel de Inmobiliaria → Marca Blanca y Dominios CSP** (`tenants.allowed_domains`).
