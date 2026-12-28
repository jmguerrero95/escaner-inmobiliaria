<?php
/**
 * Elementor Widget for INMO3D Digital Twins.
 */

if (!defined('ABSPATH')) {
    exit;
}

class Inmo3D_Elementor_Tour_Widget extends \Elementor\Widget_Base {
    public function get_name() {
        return 'inmo3d_tour_viewer';
    }

    public function get_title() {
        return __('INMO3D Tour 3D', 'inmo3d-viewer');
    }

    public function get_icon() {
        return 'eicon-cube';
    }

    public function get_categories() {
        return array('general');
    }

    protected function register_controls() {
        $this->start_controls_section(
            'section_content',
            array('label' => __('Configuración del Tour 3D', 'inmo3d-viewer'))
        );

        $this->add_control('slug', array(
            'label'       => __('Slug de la Propiedad', 'inmo3d-viewer'),
            'type'        => \Elementor\Controls_Manager::TEXT,
            'placeholder' => 'demo',
        ));

        $this->add_control('title', array(
            'label'   => __('Título', 'inmo3d-viewer'),
            'type'    => \Elementor\Controls_Manager::TEXT,
            'default' => 'Tour Virtual 3D',
        ));

        $this->add_control('poster', array(
            'label' => __('Imagen de Portada (Lazy Load)', 'inmo3d-viewer'),
            'type'  => \Elementor\Controls_Manager::MEDIA,
        ));

        $this->add_control('height', array(
            'label'   => __('Altura', 'inmo3d-viewer'),
            'type'    => \Elementor\Controls_Manager::TEXT,
            'default' => '600px',
        ));

        $this->add_control('lazy', array(
            'label'        => __('Portada Lazy Load (SEO)', 'inmo3d-viewer'),
            'type'         => \Elementor\Controls_Manager::SWITCHER,
            'label_on'     => __('Sí', 'inmo3d-viewer'),
            'label_off'    => __('No', 'inmo3d-viewer'),
            'return_value' => 'true',
            'default'      => 'true',
        ));

        $this->end_controls_section();
    }

    protected function render() {
        $settings = $this->get_settings_for_display();
        $poster_url = !empty($settings['poster']['url']) ? $settings['poster']['url'] : '';

        echo inmo3d_render_tour_html(array(
            'slug'   => $settings['slug'],
            'title'  => $settings['title'],
            'poster' => $poster_url,
            'height' => $settings['height'],
            'lazy'   => $settings['lazy'] === 'true' ? 'true' : 'false',
        ));
    }
}
