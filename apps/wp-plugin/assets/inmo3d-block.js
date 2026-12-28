(function (blocks, element, blockEditor, components) {
  var el = element.createElement;
  var InspectorControls = blockEditor.InspectorControls;
  var PanelBody = components.PanelBody;
  var TextControl = components.TextControl;
  var ToggleControl = components.ToggleControl;

  blocks.registerBlockType('inmo3d/tour-viewer', {
    title: 'INMO3D Tour 3D',
    icon: 'visibility',
    category: 'embed',
    attributes: {
      slug: { type: 'string', default: '' },
      title: { type: 'string', default: 'Tour Virtual 3D' },
      poster: { type: 'string', default: '' },
      height: { type: 'string', default: '600px' },
      lazy: { type: 'boolean', default: true },
    },
    edit: function (props) {
      var attrs = props.attributes;
      return [
        el(
          InspectorControls,
          { key: 'controls' },
          el(
            PanelBody,
            { title: 'Configuración del Gemelo Digital 3D', initialOpen: true },
            el(TextControl, {
              label: 'Slug de la Propiedad',
              value: attrs.slug,
              help: 'Ejemplo: atico-luminoso o demo',
              onChange: function (val) {
                props.setAttributes({ slug: val });
              },
            }),
            el(TextControl, {
              label: 'Título',
              value: attrs.title,
              onChange: function (val) {
                props.setAttributes({ title: val });
              },
            }),
            el(TextControl, {
              label: 'URL de Portada (Poster SEO)',
              value: attrs.poster,
              onChange: function (val) {
                props.setAttributes({ poster: val });
              },
            }),
            el(TextControl, {
              label: 'Altura',
              value: attrs.height,
              onChange: function (val) {
                props.setAttributes({ height: val });
              },
            }),
            el(ToggleControl, {
              label: 'Portada Lazy Load (SEO)',
              checked: attrs.lazy,
              onChange: function (val) {
                props.setAttributes({ lazy: val });
              },
            })
          )
        ),
        el(
          'div',
          {
            key: 'preview',
            style: {
              padding: '28px',
              borderRadius: '12px',
              background: '#0f172a',
              color: '#f8fafc',
              textAlign: 'center',
              border: '1px solid #334155',
            },
          },
          el('div', { style: { fontSize: '11px', color: '#38bdf8', fontWeight: 700 } }, 'INMO3D VISOR 3D'),
          el('div', { style: { fontSize: '18px', fontWeight: 700, marginTop: '6px' } }, attrs.title || 'Tour Virtual 3D'),
          el(
            'div',
            { style: { fontSize: '12px', color: '#94a3b8', marginTop: '6px' } },
            attrs.slug ? 'Slug: ' + attrs.slug + ' · Altura: ' + attrs.height : 'Configura el slug en el panel lateral →'
          )
        ),
      ];
    },
    save: function () {
      return null; // Dynamic PHP render_callback
    },
  });
})(window.wp.blocks, window.wp.element, window.wp.blockEditor, window.wp.components);
