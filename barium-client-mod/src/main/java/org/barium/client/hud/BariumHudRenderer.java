package org.barium.client.hud;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.font.TextRenderer;
import net.minecraft.client.gui.DrawContext;
import net.minecraft.client.render.RenderTickCounter;
import net.minecraft.entity.EquipmentSlot;
import net.minecraft.item.ItemStack;
import net.minecraft.registry.entry.RegistryEntry;
import net.minecraft.util.math.BlockPos;
import net.minecraft.util.math.Direction;
import net.minecraft.world.biome.Biome;
import org.barium.client.BariumClientMod;
import org.barium.client.config.BariumConfig;

/**
 * Sıfır kare başı string/nesne tahsisatına yakın çalışan, ultra düşük RAM tüketimli Barium HUD çizicisi.
 */
public final class BariumHudRenderer {
    // Sabit boyutlu halka tamponlar (sıfır ArrayList / boxing yükü)
    private static final long[] LEFT_CLICKS = new long[64];
    private static final long[] RIGHT_CLICKS = new long[64];
    private static int leftHead = 0;
    private static int rightHead = 0;

    // Önbelleğe alınmış metin satırları (her 180ms'de bir güncellenir)
    private static long lastRefreshMs = 0L;
    private static String cachedFps = "0 FPS";
    private static String cachedCoords = "0, 0, 0";
    private static String cachedMem = "0 MB";
    private static String cachedCps = "0 | 0 CPS";
    private static String cachedBiome = "";
    private static String cachedDirection = "Kuzey";

    private static final EquipmentSlot[] ARMOR_SLOTS = {
            EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET
    };

    private BariumHudRenderer() {}

    public static void recordLeftClick() {
        LEFT_CLICKS[leftHead & 63] = System.currentTimeMillis();
        leftHead++;
    }

    public static void recordRightClick() {
        RIGHT_CLICKS[rightHead & 63] = System.currentTimeMillis();
        rightHead++;
    }

    private static int countRecentClicks(long[] buffer, long now) {
        int count = 0;
        for (long ts : buffer) {
            if (ts > 0 && (now - ts) <= 1000L) {
                count++;
            }
        }
        return count;
    }

    private static String directionTr(Direction dir) {
        return switch (dir) {
            case NORTH -> "K (North)";
            case SOUTH -> "G (South)";
            case EAST -> "D (East)";
            case WEST -> "B (West)";
            default -> "";
        };
    }

    private static void refreshCachedStrings(MinecraftClient client, BariumConfig cfg) {
        long now = System.currentTimeMillis();
        if ((now - lastRefreshMs) < 180L) {
            return;
        }
        lastRefreshMs = now;

        if (cfg.fpsHud) {
            cachedFps = client.getCurrentFps() + " FPS";
        }
        if (cfg.coordsHud && client.player != null) {
            BlockPos pos = client.player.getBlockPos();
            cachedCoords = pos.getX() + ", " + pos.getY() + ", " + pos.getZ();
        }
        if (cfg.memoryHud) {
            Runtime rt = Runtime.getRuntime();
            long usedMb = (rt.totalMemory() - rt.freeMemory()) >> 20;
            long maxMb = rt.maxMemory() >> 20;
            cachedMem = usedMb + "/" + maxMb + " MB";
        }
        if (cfg.cpsHud) {
            int l = countRecentClicks(LEFT_CLICKS, now);
            int r = countRecentClicks(RIGHT_CLICKS, now);
            cachedCps = l + " | " + r + " CPS";
        }
        if (cfg.directionHud && client.player != null) {
            cachedDirection = directionTr(client.player.getHorizontalFacing());
        }
        if (cfg.biomeHud && client.world != null && client.player != null) {
            RegistryEntry<Biome> entry = client.world.getBiome(client.player.getBlockPos());
            cachedBiome = entry.getKey()
                    .map(k -> k.getValue().getPath().replace('_', ' '))
                    .orElse("");
        }
    }

    public static void render(DrawContext ctx, RenderTickCounter tickCounter) {
        BariumConfig cfg = BariumClientMod.config;
        if (!cfg.hudEnabled) {
            return;
        }
        MinecraftClient client = MinecraftClient.getInstance();
        if (client.options.hudHidden || client.player == null) {
            return;
        }

        refreshCachedStrings(client, cfg);

        TextRenderer font = client.textRenderer;
        int screenW = ctx.getScaledWindowWidth();
        int screenH = ctx.getScaledWindowHeight();
        int bg = cfg.panelBackgroundArgb();
        int accent = cfg.parsedAccentRgb();
        int textCol = 0xFFF1F5F9;

        float scale = Math.max(0.75f, Math.min(1.5f, cfg.hudScale));
        var matrices = ctx.getMatrices();
        matrices.push();
        matrices.scale(scale, scale, 1.0f);

        int scaledW = (int) (screenW / scale);
        int scaledH = (int) (screenH / scale);
        boolean rightAligned = cfg.hudCorner.endsWith("right");
        boolean bottomAligned = cfg.hudCorner.startsWith("bottom");

        int x = rightAligned ? scaledW - 8 : 8;
        int y = bottomAligned ? scaledH - 22 : 8;
        int step = bottomAligned ? -15 : 15;

        if (cfg.fpsHud) {
            drawPill(ctx, font, cachedFps, x, y, rightAligned, bg, accent, textCol);
            y += step;
        }
        if (cfg.coordsHud) {
            drawPill(ctx, font, cachedCoords, x, y, rightAligned, bg, accent, textCol);
            y += step;
        }
        if (cfg.directionHud && !cachedDirection.isEmpty()) {
            drawPill(ctx, font, cachedDirection, x, y, rightAligned, bg, accent, textCol);
            y += step;
        }
        if (cfg.memoryHud) {
            drawPill(ctx, font, cachedMem, x, y, rightAligned, bg, accent, textCol);
            y += step;
        }
        if (cfg.cpsHud) {
            drawPill(ctx, font, cachedCps, x, y, rightAligned, bg, accent, textCol);
            y += step;
        }
        if (cfg.biomeHud && !cachedBiome.isEmpty()) {
            drawPill(ctx, font, cachedBiome, x, y, rightAligned, bg, accent, textCol);
        }

        if (cfg.keystrokesHud) {
            int kx = 8;
            int ky = scaledH - 72;
            drawKey(ctx, font, "W", kx + 22, ky, client.options.forwardKey.isPressed(), bg, accent, textCol);
            drawKey(ctx, font, "A", kx, ky + 22, client.options.leftKey.isPressed(), bg, accent, textCol);
            drawKey(ctx, font, "S", kx + 22, ky + 22, client.options.backKey.isPressed(), bg, accent, textCol);
            drawKey(ctx, font, "D", kx + 44, ky + 22, client.options.rightKey.isPressed(), bg, accent, textCol);
            drawWideKey(ctx, font, "SPACE", kx, ky + 44, 64, client.options.jumpKey.isPressed(), bg, accent, textCol);
        }

        if (cfg.armorHud) {
            int ax = scaledW - 24;
            int ay = scaledH - 80;
            for (EquipmentSlot slot : ARMOR_SLOTS) {
                ItemStack stack = client.player.getEquippedStack(slot);
                if (!stack.isEmpty()) {
                    ctx.fill(ax - 2, ay - 1, ax + 18, ay + 17, bg);
                    ctx.drawItem(stack, ax, ay);
                    ay += 19;
                }
            }
        }

        matrices.pop();
    }

    private static void drawPill(
            DrawContext ctx,
            TextRenderer font,
            String text,
            int anchorX,
            int y,
            boolean rightAligned,
            int bg,
            int accent,
            int textCol
    ) {
        int tw = font.getWidth(text);
        int boxW = tw + 10;
        int left = rightAligned ? anchorX - boxW : anchorX;
        ctx.fill(left, y, left + boxW, y + 13, bg);
        ctx.fill(left, y, left + 2, y + 13, accent);
        ctx.drawTextWithShadow(font, text, left + 6, y + 3, textCol);
    }

    private static void drawKey(
            DrawContext ctx,
            TextRenderer font,
            String label,
            int x,
            int y,
            boolean pressed,
            int bg,
            int accent,
            int textCol
    ) {
        ctx.fill(x, y, x + 20, y + 20, pressed ? accent : bg);
        int tx = x + (20 - font.getWidth(label)) / 2;
        ctx.drawTextWithShadow(font, label, tx, y + 6, pressed ? 0xFF0B0F14 : textCol);
    }

    private static void drawWideKey(
            DrawContext ctx,
            TextRenderer font,
            String label,
            int x,
            int y,
            int w,
            boolean pressed,
            int bg,
            int accent,
            int textCol
    ) {
        ctx.fill(x, y, x + w, y + 14, pressed ? accent : bg);
        int tx = x + (w - font.getWidth(label)) / 2;
        ctx.drawTextWithShadow(font, label, tx, y + 3, pressed ? 0xFF0B0F14 : textCol);
    }
}
