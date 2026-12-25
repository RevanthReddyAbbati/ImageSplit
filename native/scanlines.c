// One decoder per disposable image worker. Pixels leave in short RGBA strips.
// The host turns fatal codec errors into JS exceptions and discards the instance.
#include <stdint.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include "jpeglib.h"
#include "png.h"

__attribute__((import_module("env"), import_name("read_file"))) int read_file(uint8_t *dest, int bytes);
__attribute__((import_module("env"), import_name("invalid_image"))) _Noreturn void invalid_image(void);

static struct jpeg_decompress_struct jpg;
static struct jpeg_error_mgr err;
static struct jpeg_source_mgr src;
static uint8_t input[256 * 1024];
static png_structp png;
static png_infop info;
static uint8_t *pixels;
static unsigned stride, capacity, remaining;

static void fatal_jpeg(j_common_ptr c) { invalid_image(); }
static void fatal_png(png_structp p, const char *msg) { invalid_image(); }
static void quiet_png(png_structp p, const char *msg) {}
static void no_op(j_decompress_ptr c) {}

static boolean fill(j_decompress_ptr c) {
    int n = read_file(input, sizeof(input));
    if (n <= 0) invalid_image();
    src.next_input_byte = input;
    src.bytes_in_buffer = n;
    return TRUE;
}

static void skip(j_decompress_ptr c, long n) {
    if (n <= 0) return;
    while ((size_t)n > src.bytes_in_buffer) {
        n -= src.bytes_in_buffer;
        fill(c);
    }
    src.bytes_in_buffer -= n;
    src.next_input_byte += n;
}

static void read_png(png_structp p, png_bytep dest, size_t n) {
    if (read_file(dest, n) != n) invalid_image();
}

static int rotated(const uint8_t *data, unsigned size) {
    if (size < 8) return 0;
    int le = data[0] == 'I';
    #define U16(p) ((unsigned)(p)[!le] + ((unsigned)(p)[le] << 8))
    const uint8_t *o = data + 4;
    unsigned offset = U16(o + (le ? 0 : 2)) | (U16(o + (le ? 2 : 0)) << 16);
    if (offset > size - 2) return 0;
    unsigned count = U16(data + offset);
    offset += 2;
    for (unsigned i = 0; i < count && size - offset >= 12; ++i, offset += 12) {
        const uint8_t *tag = data + offset;
        if (U16(tag) == 274) return U16(tag + 8) > 1;
    }
    #undef U16
    return 0;
}

// Return zero for variants requiring a browser-managed decoder.
int begin(int is_png, unsigned width, unsigned height) {
    if (!width || !height || width > 200000 || height > 200000) invalid_image();
    if (png) png_destroy_read_struct(&png, &info, NULL);
    if (jpg.mem) jpeg_destroy_decompress(&jpg);
    if (is_png) {
        png = png_create_read_struct(PNG_LIBPNG_VER_STRING, NULL, fatal_png, quiet_png);
        if (!png || !(info = png_create_info_struct(png))) invalid_image();
        png_set_user_limits(png, 200000, 200000);
        png_set_read_fn(png, NULL, read_png);
        png_read_info(png, info);
        if (png_get_image_width(png, info) != width || png_get_image_height(png, info) != height)
            invalid_image();
        png_bytep exif;
        png_uint_32 len;
        if (png_get_interlace_type(png, info) ||
            (png_get_eXIf_1(png, info, &len, &exif) && rotated(exif, len))) return 0;
        png_set_expand(png);
        png_set_strip_16(png);
        png_set_gray_to_rgb(png);
        png_set_add_alpha(png, 255, PNG_FILLER_AFTER);
        png_read_update_info(png, info);
        if (png_get_rowbytes(png, info) != width * 4) invalid_image();
    } else {
        jpg.err = jpeg_std_error(&err);
        err.error_exit = fatal_jpeg;
        jpeg_create_decompress(&jpg);
        src = (struct jpeg_source_mgr){NULL, 0, no_op, fill, skip, jpeg_resync_to_restart, no_op};
        jpg.src = &src;
        jpeg_save_markers(&jpg, JPEG_APP0 + 1, 65535);
        jpeg_read_header(&jpg, TRUE);
        if (jpg.image_width != width || jpg.image_height != height) invalid_image();
        if (jpeg_has_multiple_scans(&jpg) || jpg.num_components == 4) return 0;
        for (jpeg_saved_marker_ptr m = jpg.marker_list; m; m = m->next)
            if (m->data_length > 6 && !memcmp(m->data, "Exif\0\0", 6) &&
                rotated(m->data + 6, m->data_length - 6)) return 0;
        jpg.out_color_space = JCS_RGB;
        jpeg_start_decompress(&jpg);
        if (jpg.output_components != 3) invalid_image();
    }
    stride = width * 4;
    remaining = height;
    capacity = 2097152 / stride;
    if (!pixels) pixels = malloc(2097152);
    if (!pixels) invalid_image();
    return capacity;
}

uint8_t *rows(unsigned count) {
    if (!count || count > capacity || count > remaining) invalid_image();
    for (unsigned i = 0; i < count; ++i) {
        uint8_t *row = pixels + stride * i;
        if (png) png_read_row(png, row, NULL);
        else {
            if (jpeg_read_scanlines(&jpg, &row, 1) != 1) invalid_image();
            // Expand backwards so input and output can share the strip buffer.
            for (int x = stride / 4 - 1; x >= 0; --x) {
                row[4*x+3] = 255;
                row[4*x+2] = row[3*x+2];
                row[4*x+1] = row[3*x+1];
                row[4*x] = row[3*x];
            }
        }
    }
    remaining -= count;
    if (!remaining) {
        if (png) png_read_end(png, NULL);
        else jpeg_finish_decompress(&jpg);
    }
    return pixels;
}
