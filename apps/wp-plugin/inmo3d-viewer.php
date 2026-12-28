<?php
/**
 * Plugin Name: INMO3D Viewer Embed
 * Description: Plugin ultraligero para embeber Gemelos Digitales 3D de INMO3D mediante iframe seguro.
 * Version: 0.1.0
 * Author: INMO3D Platform
 */

if (!defined('ABSPATH')) {
    exit;
}

function inmo3d_render_tour_shortcode($atts) {
    $atts = shortcode_atts(
        array(
            'id'     => '',
            'slug'   => '',
            'host'   => 'https://app.inmo3d.local',
            'height' => '600px',
            'width'  => '100%',
        ),
        $atts,
        'inmo3d_tour'
    );

    $identifier = !empty($atts['slug']) ? $atts['slug'] : $atts['id'];
    $slug = sanitize_title($identifier);
    if (empty($slug)) {
        return '<!-- INMO3D: missing id or slug attribute -->';
    }

    $base_host = esc_url_raw(rtrim($atts['host'], '/'));
    $src = esc_url($base_host . '/viewer/' . rawurlencode($slug));
    $width = esc_attr($atts['width']);
    $height = esc_attr($atts['height']);

    return sprintf(
        '<iframe src="%s" width="%s" height="%s" style="border:0;border-radius:12px;" allow="fullscreen; xr-spatial-tracking; accelerometer; gyroscope" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>',
        $src,
        $width,
        $height
    );
}

add_shortcode('inmo3d_tour', 'inmo3d_render_tour_shortcode');
