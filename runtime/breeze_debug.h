/* Injected with -include (C and C++) or built into an object linked into the program (Rust) when Breeze debugs it.
   Breeze starts the program itself, so it owns the program's input and output, and GDB attaches a moment later.
   Attaching lets the program run on in between, so it waits here, before main, until GDB is attached and Breeze has
   set the breakpoints (it then creates the BREEZE_DEBUG_GO file). After 15 s it runs on regardless, and run without
   that variable (not by the debugger) it doesn't wait at all. */
#ifdef _WIN32
#ifdef __cplusplus
extern "C" {
#endif
__declspec(dllimport) int __stdcall IsDebuggerPresent(void);
__declspec(dllimport) void __stdcall Sleep(unsigned long ms);
__declspec(dllimport) unsigned long long __stdcall GetTickCount64(void);
__declspec(dllimport) unsigned long __stdcall GetEnvironmentVariableW(const unsigned short *name, unsigned short *buf, unsigned long size);
__declspec(dllimport) unsigned long __stdcall GetFileAttributesW(const unsigned short *path);
#ifdef __cplusplus
}
#endif

static void __attribute__((constructor)) breeze_wait_for_debugger(void) {
  static const unsigned short name[] = { 'B', 'R', 'E', 'E', 'Z', 'E', '_', 'D', 'E', 'B', 'U', 'G', '_', 'G', 'O', 0 };
  unsigned short go[1024];
  unsigned long n = GetEnvironmentVariableW(name, go, 1024);
  if (n == 0 || n >= 1024) return;
  unsigned long long until = GetTickCount64() + 15000;
  while (GetTickCount64() < until && !(IsDebuggerPresent() && GetFileAttributesW(go) != 0xFFFFFFFFul)) Sleep(5);
}
#else
/* Linux and macOS. Standard C comes from its headers; the two POSIX calls are declared here, since a strict -std=c17
   build hides them in <unistd.h> (the declarations match glibc's and macOS's). */
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#ifdef __cplusplus
extern "C" {
#endif
int access(const char *path, int mode);
int usleep(unsigned int usec);
#ifdef __linux__
int prctl(int option, ...);
#endif
#ifdef __cplusplus
}
#endif

/* Linux reports the attached tracer in /proc/self/status; elsewhere the GO file alone says Breeze is ready, as Breeze
   creates it only once GDB has attached and the breakpoints are set. */
static int breeze_traced(void) {
#ifdef __linux__
  FILE *f = fopen("/proc/self/status", "r");
  char line[256];
  int traced = 0;
  if (!f) return 1;
  while (fgets(line, sizeof line, f)) {
    if (line[0] == 'T' && line[1] == 'r' && line[2] == 'a' && line[3] == 'c' && line[4] == 'e' && line[5] == 'r' && line[6] == 'P') {
      const char *p = line + 10;
      while (*p == ' ' || *p == '\t') p++;
      traced = *p && *p != '0';
      break;
    }
  }
  fclose(f);
  return traced;
#else
  return 1;
#endif
}

static void __attribute__((constructor)) breeze_wait_for_debugger(void) {
  const char *go = getenv("BREEZE_DEBUG_GO");
  if (!go || !*go) return;
#ifdef __linux__
  /* GDB isn't this program's parent, and Ubuntu's Yama (ptrace_scope 1) lets only a parent attach unless the program
     allows it: PR_SET_PTRACER (0x59616d61) with PR_SET_PTRACER_ANY. Harmless where Yama is off. */
  prctl(0x59616d61, (unsigned long)-1, 0UL, 0UL, 0UL);
#endif
  time_t until = time(0) + 15;
  while (time(0) < until && !(breeze_traced() && access(go, 0) == 0)) usleep(5000);
}
#endif
