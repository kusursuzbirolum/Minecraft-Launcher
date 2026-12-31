package org.barium.client.screen;

import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.gui.screen.Screen;
import net.minecraft.client.gui.widget.ButtonWidget;
import net.minecraft.text.Text;
import org.barium.client.BariumClientMod;
import org.barium.client.config.BariumConfig;

/**
 * Right Shift tuşuyla açılan özel Barium Client HUD Menüsü.
 * Ek kütüphane olmadan saf hafif vanilla Screen kullanır.
 */
public final class BariumHudMenuScreen extends Screen {
    private static final String[] CORNERS = { "top-left", "top-right", "bottom-left", "bottom-right" };
    private static final String[] ACCENTS = { "#10B981", "#22C55E", "#0EA5E9", "#F59E0B", "#EC4899" };

    private final Screen parent;
    private String ramStatus = "";

    public BariumHudMenuScreen(Screen parent) {
        super(Text.literal("Barium HUD Menüsü"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        BariumConfig cfg = BariumClientMod.config;
        int centerX = this.width / 2;
        int topY = Math.max(20, (this.height - 256) / 2);
        int colL = centerX - 154;
        int colR = centerX + 4;
        int w = 150;
        int h = 20;

        addDrawableChild(toggleBtn(colL, topY + 34, w, h, "HUD Aktif", () -> cfg.hudEnabled, v -> cfg.hudEnabled = v));
        addDrawableChild(toggleBtn(colR, topY + 34, w, h, "FPS Sayacı", () -> cfg.fpsHud, v -> cfg.fpsHud = v));

        addDrawableChild(toggleBtn(colL, topY + 58, w, h, "Koordinatlar", () -> cfg.coordsHud, v -> cfg.coordsHud = v));
        addDrawableChild(toggleBtn(colR, topY + 58, w, h, "RAM Göstergesi", () -> cfg.memoryHud, v -> cfg.memoryHud = v));

        addDrawableChild(toggleBtn(colL, topY + 82, w, h, "Keystrokes", () -> cfg.keystrokesHud, v -> cfg.keystrokesHud = v));
        addDrawableChild(toggleBtn(colR, topY + 82, w, h, "CPS Sayacı", () -> cfg.cpsHud, v -> cfg.cpsHud = v));

        addDrawableChild(toggleBtn(colL, topY + 106, w, h, "Zırh Göstergesi", () -> cfg.armorHud, v -> cfg.armorHud = v));
        addDrawableChild(toggleBtn(colR, topY + 106, w, h, "Biyom Adı", () -> cfg.biomeHud, v -> cfg.biomeHud = v));

        addDrawableChild(toggleBtn(colL, topY + 130, w, h, "Yön (Pusula)", () -> cfg.directionHud, v -> cfg.directionHud = v));
        addDrawableChild(toggleBtn(colR, topY + 130, w, h, "Gece Görüşü (G)", () -> cfg.fullBright, v -> cfg.fullBright = v));

        addDrawableChild(toggleBtn(colL, topY + 154, w, h, "Yumuşak Zoom", () -> cfg.smoothZoom, v -> cfg.smoothZoom = v));
        addDrawableChild(toggleBtn(colR, topY + 154, w, h, "Düşük RAM Modu", () -> cfg.lowMemoryMode, v -> cfg.lowMemoryMode = v));

        addDrawableChild(ButtonWidget.builder(
                Text.literal("Konum: " + cornerLabel(cfg.hudCorner)),
                btn -> {
                    int idx = 0;
                    for (int i = 0; i < CORNERS.length; i++) {
                        if (CORNERS[i].equals(cfg.hudCorner)) {
                            idx = (i + 1) % CORNERS.length;
                            break;
                        }
                    }
                    cfg.hudCorner = CORNERS[idx];
                    btn.setMessage(Text.literal("Konum: " + cornerLabel(cfg.hudCorner)));
                }
        ).dimensions(colL, topY + 182, w, h).build());

        addDrawableChild(ButtonWidget.builder(
                Text.literal("Renk: " + cfg.accentColor),
                btn -> {
                    int idx = 0;
                    for (int i = 0; i < ACCENTS.length; i++) {
                        if (ACCENTS[i].equalsIgnoreCase(cfg.accentColor)) {
                            idx = (i + 1) % ACCENTS.length;
                            break;
                        }
                    }
                    cfg.accentColor = ACCENTS[idx];
                    btn.setMessage(Text.literal("Renk: " + cfg.accentColor));
                }
        ).dimensions(colR, topY + 182, w, h).build());

        addDrawableChild(ButtonWidget.builder(
                Text.literal("Ölçek: " + Math.round(cfg.hudScale * 100) + "%"),
                btn -> {
                    cfg.hudScale += 0.1f;
                    if (cfg.hudScale > 1.41f) cfg.hudScale = 0.8f;
                    btn.setMessage(Text.literal("Ölçek: " + Math.round(cfg.hudScale * 100) + "%"));
                }
        ).dimensions(colL, topY + 206, w, h).build());

        addDrawableChild(ButtonWidget.builder(
                Text.literal("Zoom FOV: " + cfg.zoomFov),
                btn -> {
                    cfg.zoomFov += 5;
                    if (cfg.zoomFov > 50) cfg.zoomFov = 15;
                    btn.setMessage(Text.literal("Zoom FOV: " + cfg.zoomFov));
                }
        ).dimensions(colR, topY + 206, w, h).build());

        // Anlık RAM temizleme + kaydetme
        addDrawableChild(ButtonWidget.builder(
                Text.literal("RAM Temizle"),
                btn -> {
                    Runtime rt = Runtime.getRuntime();
                    long before = (rt.totalMemory() - rt.freeMemory()) >> 20;
                    System.gc();
                    long after = (rt.totalMemory() - rt.freeMemory()) >> 20;
                    long freed = Math.max(0, before - after);
                    ramStatus = "Temizlendi: -" + freed + " MB (" + after + " MB kullanımda)";
                }
        ).dimensions(colL, topY + 234, w, 22).build());

        addDrawableChild(ButtonWidget.builder(
                Text.literal("Kaydet ve Kapat"),
                btn -> close()
        ).dimensions(colR, topY + 234, w, 22).build());
    }

    private interface BoolGetter { boolean get(); }
    private interface BoolSetter { void set(boolean val); }

    private ButtonWidget toggleBtn(int x, int y, int w, int h, String name, BoolGetter getter, BoolSetter setter) {
        return ButtonWidget.builder(
                Text.literal(name + ": " + (getter.get() ? "AÇIK" : "KAPALI")),
                btn -> {
                    boolean next = !getter.get();
                    setter.set(next);
                    btn.setMessage(Text.literal(name + ": " + (next ? "AÇIK" : "KAPALI")));
                }
        ).dimensions(x, y, w, h).build();
    }

    private static String cornerLabel(String corner) {
        return switch (corner) {
            case "top-right" -> "Sağ Üst";
            case "bottom-left" -> "Sol Alt";
            case "bottom-right" -> "Sağ Alt";
            default -> "Sol Üst";
        };
    }

    @Override
    public void render(DrawContext ctx, int mouseX, int mouseY, float delta) {
        ctx.fill(0, 0, this.width, this.height, 0x99000000);
        int centerX = this.width / 2;
        int topY = Math.max(20, (this.height - 256) / 2);
        int accent = BariumClientMod.config.parsedAccentRgb();

        ctx.fill(centerX - 166, topY - 10, centerX + 166, topY + 276, 0xF00B0F14);
        ctx.fill(centerX - 166, topY - 10, centerX + 166, topY - 8, accent);
        ctx.drawCenteredTextWithShadow(this.textRenderer, "Barium Client — Özel HUD Menüsü", centerX, topY + 3, 0xFFF1F5F9);
        ctx.drawCenteredTextWithShadow(this.textRenderer, "Right Shift: Menü · C: Zoom · K: HUD · G: Işık", centerX, topY + 17, 0xFF94A3B8);

        if (!ramStatus.isEmpty()) {
            ctx.drawCenteredTextWithShadow(this.textRenderer, ramStatus, centerX, topY + 262, accent);
        }

        super.render(ctx, mouseX, mouseY, delta);
    }

    @Override
    public void close() {
        BariumClientMod.config.save();
        if (this.client != null) {
            this.client.setScreen(this.parent);
        }
    }

    @Override
    public boolean shouldPause() {
        return false;
    }
}
