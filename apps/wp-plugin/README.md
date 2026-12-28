# WordPress Plugin (Ultraligero)

Espacio reservado para el plugin de WordPress que embebe el visor independiente de `/apps/web` sin exponer claves ni almacenamiento directo.

## Uso (Shortcode)
```text
[inmo3d_tour slug="mi-propiedad" host="http://localhost:3000" height="600px"]
```

El dominio del sitio WordPress debe estar incluido en `tenants.allowed_domains` para que la cabecera `Content-Security-Policy: frame-ancestors` autorice el iframe.
