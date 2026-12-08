package io.flwrs.kiosk;

import android.util.Log;

import java.io.BufferedReader;
import java.io.InputStreamReader;

/**
 * A program the kiosk keeps running beside the page, such as a flwrs plugin
 * reading a sensor on the device: a shell command, run with /system/bin/sh,
 * started again 5 s after it ends. Its output goes to the log (tag
 * FlwrsKiosk). One per app process, whichever activity sets it.
 *
 *   adb shell am start -n io.flwrs.kiosk/.KioskActivity -e helper 'sh /data/local/tmp/x.sh'
 *
 * An empty command stops it.
 */
final class Helper implements Runnable {
    private static final long RESTART_MS = 5_000;
    private static Helper current;

    private final String command;
    private volatile boolean stopped;
    private Process process;

    private Helper(String command) {
        this.command = command;
    }

    /** Runs `command` (null or empty: nothing), stopping a different one first. */
    static synchronized void set(String command) {
        if (command != null && command.isEmpty()) command = null;
        if (current != null) {
            if (current.command.equals(command)) return;
            current.stop();
            current = null;
        }
        if (command == null) return;
        current = new Helper(command);
        Thread t = new Thread(current, "kiosk-helper");
        t.setDaemon(true);
        t.start();
    }

    private void stop() {
        stopped = true;
        Process p;
        synchronized (this) { p = process; }
        if (p != null) p.destroy();
        Log.i(KioskActivity.TAG, "helper stopped: " + command);
    }

    @Override
    public void run() {
        while (!stopped) {
            try {
                Log.i(KioskActivity.TAG, "helper starting: " + command);
                Process p = new ProcessBuilder("/system/bin/sh", "-c", command)
                        .redirectErrorStream(true)
                        .start();
                synchronized (this) { process = p; }
                if (stopped) p.destroy();
                BufferedReader out = new BufferedReader(new InputStreamReader(p.getInputStream(), "UTF-8"));
                for (String line; (line = out.readLine()) != null; ) {
                    Log.i(KioskActivity.TAG, "helper: " + line);
                }
                int code = p.waitFor();
                if (stopped) return;
                Log.w(KioskActivity.TAG, "helper exited (" + code + "); again in " + RESTART_MS / 1000 + " s");
            } catch (Exception e) {
                if (stopped) return;
                Log.w(KioskActivity.TAG, "helper failed: " + e + "; again in " + RESTART_MS / 1000 + " s");
            }
            try {
                Thread.sleep(RESTART_MS);
            } catch (InterruptedException e) {
                return;
            }
        }
    }
}
