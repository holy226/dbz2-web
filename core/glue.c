// libretro Nestopia <-> JS 연결층. 설정은 HD판 Core.cs와 같다.
#include <stdint.h>
#include <stdbool.h>
#include <string.h>
#include <emscripten/emscripten.h>
#include "libretro.h"

#define W 256
#define H 240
#define AUDIO_MAX 8192 /* 스테레오 프레임 수 */

static uint32_t frame[W * H];
static int16_t audio[AUDIO_MAX * 2];
static int audio_frames;
static int buttons;
static int bad;
static int quiet;
static struct retro_system_av_info av;

static bool env(unsigned n, void *p) {
  switch (n) {
  case RETRO_ENVIRONMENT_SET_PIXEL_FORMAT: /* 10 */
    return *(const int *)p == RETRO_PIXEL_FORMAT_XRGB8888;
  case RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY: /* 9 */
  case RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY:   /* 31 */
    *(const char **)p = ".";
    return true;
  case RETRO_ENVIRONMENT_GET_VARIABLE: { /* 15 */
    struct retro_variable *v = (struct retro_variable *)p;
    if (v->key && strncmp(v->key, "nestopia_overscan", 17) == 0) {
      v->value = "0";
      return true;
    }
    v->value = NULL;
    return false;
  }
  case RETRO_ENVIRONMENT_GET_VARIABLE_UPDATE: /* 17 */
    *(bool *)p = false;
    return true;
  }
  return false;
}

static void video(const void *data, unsigned w, unsigned h, size_t pitch) {
  if (!data || quiet) return;
  if (w != W || h != H) { bad = 1; return; }
  for (unsigned y = 0; y < H; y++) {
    const uint32_t *src = (const uint32_t *)((const uint8_t *)data + y * pitch);
    uint32_t *dst = frame + y * W;
    for (unsigned x = 0; x < W; x++) dst[x] = src[x] | 0xFF000000u;
  }
}

static size_t audio_batch(const int16_t *data, size_t n) {
  size_t room = AUDIO_MAX - (size_t)audio_frames;
  size_t k = n < room ? n : room;
  memcpy(audio + audio_frames * 2, data, k * 2 * sizeof(int16_t));
  audio_frames += (int)k;
  return n;
}

static void audio_sample(int16_t l, int16_t r) { (void)l; (void)r; }
static void input_poll(void) {}

static int16_t input_state(unsigned port, unsigned device, unsigned index, unsigned id) {
  (void)index;
  if (port != 0 || device != RETRO_DEVICE_JOYPAD) return 0;
  return (int16_t)(id == 256 ? buttons : (buttons >> id) & 1);
}

EMSCRIPTEN_KEEPALIVE int dbz_init(const uint8_t *rom, int len) {
  retro_set_environment(env);
  retro_set_video_refresh(video);
  retro_set_audio_sample(audio_sample);
  retro_set_audio_sample_batch(audio_batch);
  retro_set_input_poll(input_poll);
  retro_set_input_state(input_state);
  retro_init();
  struct retro_game_info g = { "local.nes", rom, (size_t)len, NULL };
  if (!retro_load_game(&g)) return 0;
  if (!retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM) ||
      retro_get_memory_size(RETRO_MEMORY_SYSTEM_RAM) < 2048) return 0;
  retro_get_system_av_info(&av);
  return 1;
}

EMSCRIPTEN_KEEPALIVE void dbz_run(int b) {
  audio_frames = 0;
  buttons = b;
  retro_run();
}

/* Core.shadow용: 1이면 화면 버퍼를 건드리지 않는다(HD판 quiet). */
EMSCRIPTEN_KEEPALIVE void dbz_quiet(int q) { quiet = q; }

EMSCRIPTEN_KEEPALIVE uint32_t *dbz_frame(void) { return frame; }
EMSCRIPTEN_KEEPALIVE int16_t *dbz_audio(void) { return audio; }
EMSCRIPTEN_KEEPALIVE int dbz_audio_frames(void) { return audio_frames; }
EMSCRIPTEN_KEEPALIVE uint8_t *dbz_ram(void) {
  return (uint8_t *)retro_get_memory_data(RETRO_MEMORY_SYSTEM_RAM);
}
EMSCRIPTEN_KEEPALIVE int dbz_state_size(void) { return (int)retro_serialize_size(); }
EMSCRIPTEN_KEEPALIVE int dbz_save(uint8_t *dst) {
  return retro_serialize(dst, retro_serialize_size()) ? 1 : 0;
}
EMSCRIPTEN_KEEPALIVE int dbz_load(const uint8_t *src, int len) {
  return retro_unserialize(src, (size_t)len) ? 1 : 0;
}
EMSCRIPTEN_KEEPALIVE double dbz_fps(void) { return av.timing.fps; }
EMSCRIPTEN_KEEPALIVE double dbz_sample_rate(void) { return av.timing.sample_rate; }
EMSCRIPTEN_KEEPALIVE int dbz_bad(void) { return bad; }

/* 카트리지 저장 칩(이 게임은 24C02 EEPROM 256바이트). 없으면 크기 0. */
EMSCRIPTEN_KEEPALIVE uint8_t *dbz_sram(void) {
  return (uint8_t *)retro_get_memory_data(RETRO_MEMORY_SAVE_RAM);
}
EMSCRIPTEN_KEEPALIVE int dbz_sram_size(void) { return (int)retro_get_memory_size(RETRO_MEMORY_SAVE_RAM); }
