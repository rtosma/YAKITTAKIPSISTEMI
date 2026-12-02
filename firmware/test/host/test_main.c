#include "yt_test.h"

int yt_test_failures = 0;
int yt_test_checks = 0;

int main(void)
{
    struct { const char *name; void (*fn)(void); } suites[] = {
        { "hmac (FW-1308)", test_hmac },
        { "flow (FW-1304)", test_flow },
        { "session (FUEL-401 / FW-1303)", test_session },
        { "failopen (FW-1310)", test_failopen },
        { "persist (FW-1314)", test_persist },
        { "api (FW-1307 / FUEL-401)", test_api },
        { "cmd (FW-1307 / FUEL-404.1)", test_cmd },
        { "rfid (FW-1302)", test_rfid },
        { "queue (FW-1309)", test_queue },
        { "sync-batch (FW-1309)", test_sync },
        { "lists (FW-1310)", test_lists },
        { "list api (FW-1310)", test_list_api },
        { "ekran + buzzer (FW-1316)", test_ui },
        { "akışmetre arızası (FW-1315)", test_fault },
        { "OTA (FW-1311)", test_ota },
        { "kurulum portalı (FW-1317)", test_setup },
        { "harici RTC (FW-1312)", test_rtc },
    };
    for (size_t i = 0; i < sizeof suites / sizeof suites[0]; i++) {
        int before = yt_test_failures;
        suites[i].fn();
        printf("%s %s\n", yt_test_failures == before ? "✅" : "❌", suites[i].name);
    }
    printf("\n%d kontrol, %d başarısız\n", yt_test_checks, yt_test_failures);
    return yt_test_failures == 0 ? 0 : 1;
}
