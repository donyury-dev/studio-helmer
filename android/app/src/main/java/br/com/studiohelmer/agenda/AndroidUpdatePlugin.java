package br.com.studiohelmer.agenda;

import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AndroidUpdate")
public class AndroidUpdatePlugin extends Plugin {
    private static final String PREFERENCES = "studio_helmer_updates";
    private static final String MIME = "application/vnd.android.package-archive";

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
    }

    private DownloadManager downloads() {
        return (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
    }

    private JSObject currentStatus() {
        SharedPreferences saved = preferences();
        long id = saved.getLong("downloadId", -1);
        String version = saved.getString("version", "");
        String status = "missing";
        if (id != -1) {
            try (Cursor cursor = downloads().query(new DownloadManager.Query().setFilterById(id))) {
                if (cursor != null && cursor.moveToFirst()) {
                    int state = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    if (state == DownloadManager.STATUS_SUCCESSFUL && downloads().getUriForDownloadedFile(id) != null) status = "ready";
                    else if (state == DownloadManager.STATUS_FAILED) status = "failed";
                    else if (state == DownloadManager.STATUS_PENDING || state == DownloadManager.STATUS_PAUSED || state == DownloadManager.STATUS_RUNNING) status = "downloading";
                    else status = "failed";
                }
            }
        }
        JSObject result = new JSObject();
        result.put("status", status);
        result.put("version", version);
        return result;
    }

    @PluginMethod
    public void status(PluginCall call) {
        try {
            call.resolve(currentStatus());
        } catch (Exception error) {
            call.reject("Não foi possível consultar o download da atualização.", error);
        }
    }

    @PluginMethod
    public synchronized void start(PluginCall call) {
        String version = call.getString("version", "");
        String url = call.getString("url", "");
        boolean retry = Boolean.TRUE.equals(call.getBoolean("retry", false));
        if (!version.matches("v?[0-9]+\\.[0-9]+\\.[0-9]+") || !url.equals("https://github.com/donyury-dev/studio-helmer/releases/download/" + version + "/studio-helmer.apk")) {
            call.reject("O endereço da atualização é inválido.");
            return;
        }
        try {
            SharedPreferences saved = preferences();
            long oldId = saved.getLong("downloadId", -1);
            JSObject current = currentStatus();
            String state = current.getString("status");
            if (version.equals(saved.getString("version", "")) && (state.equals("ready") || state.equals("downloading") || (state.equals("failed") && !retry))) {
                call.resolve(current);
                return;
            }
            if (oldId != -1) downloads().remove(oldId);
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle("Studio Helmer " + version);
            request.setDescription("Baixando atualização do aplicativo");
            request.setMimeType(MIME);
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalFilesDir(getContext(), Environment.DIRECTORY_DOWNLOADS, "studio-helmer-" + version + "-" + System.currentTimeMillis() + ".apk");
            long id = downloads().enqueue(request);
            saved.edit().putLong("downloadId", id).putString("version", version).apply();
            JSObject result = new JSObject();
            result.put("status", "downloading");
            result.put("version", version);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível iniciar o download da atualização.", error);
        }
    }

    @PluginMethod
    public void install(PluginCall call) {
        try {
            if (!"ready".equals(currentStatus().getString("status"))) {
                call.reject("A atualização ainda não terminou de baixar.");
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
                Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
                getActivity().startActivity(settings);
                JSObject result = new JSObject();
                result.put("permissionRequired", true);
                call.resolve(result);
                return;
            }
            Uri uri = downloads().getUriForDownloadedFile(preferences().getLong("downloadId", -1));
            if (uri == null) {
                call.reject("O arquivo baixado não está disponível. Baixe a atualização novamente.");
                return;
            }
            Intent install = new Intent(Intent.ACTION_VIEW);
            install.setDataAndType(uri, MIME);
            install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(install);
            JSObject result = new JSObject();
            result.put("permissionRequired", false);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Não foi possível abrir o instalador da atualização.", error);
        }
    }
}
