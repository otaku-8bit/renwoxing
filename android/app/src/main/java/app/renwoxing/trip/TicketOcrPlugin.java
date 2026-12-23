package app.renwoxing.trip;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;

/** A single, transient image. No file, user identity, analytics payload or OCR text is logged here. */
@CapacitorPlugin(name = "TicketOcr")
public final class TicketOcrPlugin extends Plugin {
    @PluginMethod
    public void recognize(PluginCall call) {
        String source = call.getString("jpeg", "");
        if (source.isEmpty() || source.length() > 10 * 1024 * 1024) {
            call.reject("请选择清晰的票面照片");
            return;
        }
        Bitmap image = null;
        TextRecognizer recognizer = null;
        try {
            byte[] bytes = Base64.decode(source, Base64.DEFAULT);
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
            if (options.outWidth < 1 || options.outHeight < 1 ||
                options.outWidth > 3072 || options.outHeight > 3072 ||
                !"image/jpeg".equals(options.outMimeType)) {
                call.reject("照片无法读取，请重拍或手动补全");
                return;
            }
            image = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (image == null) {
                call.reject("照片无法读取，请重拍或手动补全");
                return;
            }
            recognizer = TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build());
            final TextRecognizer worker = recognizer;
            final Bitmap bitmap = image;
            worker.process(InputImage.fromBitmap(bitmap, 0)).addOnCompleteListener(task -> {
                try {
                    if (task.isSuccessful()) {
                        JSObject reply = new JSObject();
                        reply.put("text", task.getResult().getText());
                        call.resolve(reply);
                    } else call.reject("没有认清，请重拍或手动补全");
                } finally {
                    worker.close();
                    bitmap.recycle();
                }
            });
        } catch (RuntimeException ex) {
            if (recognizer != null) recognizer.close();
            if (image != null) image.recycle();
            call.reject("无法识别照片，请重拍或手动补全");
        }
    }
}

