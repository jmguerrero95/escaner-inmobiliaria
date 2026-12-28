<?php
/**
 * Plugin Name: INMO3D Viewer Embed
 * Description: Embed de Gemelos Digitales 3D de INMO3D con panel de ajustes (API Key), Portada Lazy Load SEO, Shortcode, bloque Gutenberg y widget Elementor.
 * Version: 1.0.0
 * Author: INMO3D Platform
 * Text Domain: inmo3d-viewer
 */

if (!defined('ABSPATH')) {
    exit;
}

define('INMO3D_VIEWER_VERSION', '1.0.0');
define('INMO3D_VIEWER_URL', plugin_dir_url(__FILE__));
define('INMO3D_VIEWER_PATH', plugin_dir_path(__FILE__));

function inmo3d_sanitize_css_size($value, $fallback = '600px') {
    $clean = trim((string) $value);
    if (preg_match('/^\d+(\.\d+)?(px|%|vh|vw|rem|em)$/i', $clean)) {
        return $clean;
    }
    return $fallback;
}

function inmo3d_sanitize_host_url($url) {
    $clean = esc_url_raw(rtrim((string) $url, '/'));
    $scheme = wp_parse_url($clean, PHP_URL_SCHEME);
    if (!in_array(strtolower((string) $scheme), array('http', 'https'), true)) {
        return 'https://app.inmo3d.local';
    }
    return $clean;
}

/**
 * 1. Settings Page (Ajustes -> INMO3D Visor 3D)
 */
function inmo3d_register_settings() {
    register_setting('inmo3d_settings_group', 'inmo3d_api_host', array(
        'type'              => 'string',
        'sanitize_callback' => 'inmo3d_sanitize_host_url',
        'default'           => 'https://app.inmo3d.local',
    ));
    register_setting('inmo3d_settings_group', 'inmo3d_api_key', array(
        'type'              => 'string',
        'sanitize_callback' => 'sanitize_text_field',
        'default'           => '',
    ));
    register_setting('inmo3d_settings_group', 'inmo3d_default_height', array(
        'type'              => 'string',
        'sanitize_callback' => function ($v) { return inmo3d_sanitize_css_size($v, '600px'); },
        'default'           => '600px',
    ));
    register_setting('inmo3d_settings_group', 'inmo3d_lazy_cover', array(
        'type'              => 'string',
        'sanitize_callback' => function ($v) { return $v === '1' ? '1' : '0'; },
        'default'           => '1',
    ));
}
add_action('admin_init', 'inmo3d_register_settings');

function inmo3d_add_admin_menu() {
    add_options_page(
        'INMO3D Visor 3D',
        'INMO3D Visor 3D',
        'manage_options',
        'inmo3d-viewer',
        'inmo3d_render_settings_page'
    );
}
add_action('admin_menu', 'inmo3d_add_admin_menu');

function inmo3d_render_settings_page() {
    if (!current_user_can('manage_options')) {
        return;
    }
    $host   = get_option('inmo3d_api_host', 'https://app.inmo3d.local');
    $apikey = get_option('inmo3d_api_key', '');
    $height = get_option('inmo3d_default_height', '600px');
    $lazy   = get_option('inmo3d_lazy_cover', '1');
    ?>
    <div class="wrap">
        <h1>INMO3D — Ajustes del Visor 3D</h1>
        <p>Configura la conexión con tu cuenta SaaS de INMO3D. Recuerda añadir el dominio de este sitio WordPress en <strong>Dominios permitidos (CSP)</strong> dentro de tu panel de inmobiliaria.</p>
        <form method="post" action="options.php">
            <?php settings_fields('inmo3d_settings_group'); ?>
            <table class="form-table" role="presentation">
                <tr>
                    <th scope="row"><label for="inmo3d_api_host">URL de la Plataforma</label></th>
                    <td>
                        <input name="inmo3d_api_host" type="url" id="inmo3d_api_host" value="<?php echo esc_attr($host); ?>" class="regular-text" placeholder="https://app.tu-plataforma.com" />
                        <p class="description">Base URL del visor independiente Next.js (sin barra final).</p>
                    </td>
                </tr>
                <tr>
                    <th scope="row"><label for="inmo3d_api_key">API Key de Inmobiliaria</label></th>
                    <td>
                        <input name="inmo3d_api_key" type="password" id="inmo3d_api_key" value="<?php echo esc_attr($apikey); ?>" class="regular-text" autocomplete="off" />
                        <p class="description">Obtén o rota esta clave desde tu Panel de Inmobiliaria → Marca Blanca e Integración.</p>
                    </td>
                </tr>
                <tr>
                    <th scope="row"><label for="inmo3d_default_height">Altura por defecto</label></th>
                    <td>
                        <input name="inmo3d_default_height" type="text" id="inmo3d_default_height" value="<?php echo esc_attr($height); ?>" class="small-text" />
                        <p class="description">Ejemplo: <code>600px</code> o <code>75vh</code>.</p>
                    </td>
                </tr>
                <tr>
                    <th scope="row">Portada Lazy Load (SEO)</th>
                    <td>
                        <label>
                            <input name="inmo3d_lazy_cover" type="checkbox" value="1" <?php checked($lazy, '1'); ?> />
                            Activar carga diferida con portada ("Explorar Tour 3D") para no penalizar Core Web Vitals / LCP.
                        </label>
                    </td>
                </tr>
            </table>
            <?php submit_button('Guardar ajustes'); ?>
        </form>
        <hr />
        <h2>Shortcode disponible</h2>
        <code>[inmo3d_tour slug="mi-propiedad" title="Ático Luminoso" poster="https://.../portada.jpg" height="600px" lazy="true"]</code>
    </div>
    <?php
}

/**
 * 2. Front-end assets (enqueued only when a tour is rendered)
 */
function inmo3d_register_assets() {
    wp_register_style(
        'inmo3d-viewer-css',
        INMO3D_VIEWER_URL . 'assets/inmo3d-viewer.css',
        array(),
        INMO3D_VIEWER_VERSION
    );
    wp_register_script(
        'inmo3d-lazy-js',
        INMO3D_VIEWER_URL . 'assets/inmo3d-lazy.js',
        array(),
        INMO3D_VIEWER_VERSION,
        true
    );
}
add_action('wp_enqueue_scripts', 'inmo3d_register_assets');

/**
 * 3. Shared Renderer (used by Shortcode, Gutenberg block & Elementor widget)
 */
function inmo3d_render_tour_html($raw_atts) {
    $default_host   = get_option('inmo3d_api_host', 'https://app.inmo3d.local');
    $default_height = get_option('inmo3d_default_height', '600px');
    $default_lazy   = get_option('inmo3d_lazy_cover', '1') === '1' ? 'true' : 'false';

    $atts = shortcode_atts(
        array(
            'id'     => '',
            'slug'   => '',
            'host'   => $default_host,
            'title'  => 'Tour Virtual 3D',
            'poster' => '',
            'height' => $default_height,
            'width'  => '100%',
            'lazy'   => $default_lazy,
        ),
        $raw_atts,
        'inmo3d_tour'
    );

    $identifier = !empty($atts['slug']) ? $atts['slug'] : $atts['id'];
    $slug = sanitize_title($identifier);
    if (empty($slug)) {
        return '<!-- INMO3D: missing id or slug attribute -->';
    }

    wp_enqueue_style('inmo3d-viewer-css');

    $base_host = inmo3d_sanitize_host_url($atts['host']);
    $src       = esc_url($base_host . '/viewer/' . rawurlencode($slug));
    $width     = esc_attr(inmo3d_sanitize_css_size($atts['width'], '100%'));
    $height    = esc_attr(inmo3d_sanitize_css_size($atts['height'], '600px'));
    $title     = esc_attr($atts['title']);
    $poster    = esc_url($atts['poster']);
    $use_lazy  = filter_var($atts['lazy'], FILTER_VALIDATE_BOOLEAN);

    if ($use_lazy) {
        wp_enqueue_script('inmo3d-lazy-js');
        $bg_style = $poster ? sprintf(' style="background-image:url(\'%s\');"', $poster) : '';
        return sprintf(
            '<div class="inmo3d-facade" data-inmo3d-src="%s" data-inmo3d-title="%s" style="width:%s;height:%s;" role="button" tabindex="0" aria-label="Cargar %s">' .
                '<div class="inmo3d-facade-bg"%s></div>' .
                '<div class="inmo3d-facade-overlay">' .
                    '<span class="inmo3d-facade-badge">Gemelo Digital 3D</span>' .
                    '<span class="inmo3d-facade-title">%s</span>' .
                    '<span class="inmo3d-facade-btn">▶ Explorar Tour 3D</span>' .
                '</div>' .
            '</div>',
            $src,
            $title,
            $width,
            $height,
            $title,
            $bg_style,
            esc_html($atts['title'])
        );
    }

    return sprintf(
        '<div class="inmo3d-frame-wrap" style="width:%s;height:%s;">' .
            '<iframe src="%s" title="%s" class="inmo3d-iframe" allow="fullscreen; xr-spatial-tracking; accelerometer; gyroscope" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>' .
        '</div>',
        $width,
        $height,
        $src,
        $title
    );
}

add_shortcode('inmo3d_tour', 'inmo3d_render_tour_html');

/**
 * 4. Native Gutenberg Block (`inmo3d/tour-viewer`)
 */
function inmo3d_register_gutenberg_block() {
    if (!function_exists('register_block_type')) {
        return;
    }

    wp_register_script(
        'inmo3d-block-js',
        INMO3D_VIEWER_URL . 'assets/inmo3d-block.js',
        array('wp-blocks', 'wp-element', 'wp-block-editor', 'wp-components'),
        INMO3D_VIEWER_VERSION,
        true
    );

    register_block_type('inmo3d/tour-viewer', array(
        'editor_script'   => 'inmo3d-block-js',
        'render_callback' => 'inmo3d_render_tour_html',
        'attributes'      => array(
            'slug'   => array('type' => 'string', 'default' => ''),
            'title'  => array('type' => 'string', 'default' => 'Tour Virtual 3D'),
            'poster' => array('type' => 'string', 'default' => ''),
            'height' => array('type' => 'string', 'default' => '600px'),
            'lazy'   => array('type' => 'boolean', 'default' => true),
        ),
    ));
}
add_action('init', 'inmo3d_register_gutenberg_block');

/**
 * 5. Elementor Widget (registered automatically if Elementor is active)
 */
function inmo3d_register_elementor_widget($widgets_manager) {
    $widget_file = INMO3D_VIEWER_PATH . 'includes/class-inmo3d-elementor-widget.php';
    if (file_exists($widget_file)) {
        require_once $widget_file;
        $widgets_manager->register(new \Inmo3D_Elementor_Tour_Widget());
    }
}
add_action('elementor/widgets/register', 'inmo3d_register_elementor_widget');
