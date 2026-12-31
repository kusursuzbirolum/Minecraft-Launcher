package org.barium.client.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import net.minecraft.client.MinecraftClient;

import java.io.IOException;
import java.io.Reader;
import java.io.Writer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/**
 * Barium Launcher ile birebir paylaşılan hafif JSON yapılandırma sınıfı (barium-client.json).
 */
public final class BariumConfig {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final String FILE_NAME = "barium-client.json";

    public int schemaVersion = 3;
    public boolean entityShadows = false;
    public boolean smoothLighting = true;
    public boolean bobView = false;
    public float fovEffectScale = 0.25f;
    public float screenEffectScale = 0.4f;
    public int renderDistance = 8;
    public int simulationDistance = 5;
    public int biomeBlendRadius = 0;
    public int maxFps = 160;
    public boolean lowMemoryMode = true;
    public boolean autoApplyOnLaunch = true;
    public boolean fullBright = false;

    public boolean hudEnabled = true;
    public boolean fpsHud = true;
    public boolean coordsHud = true;
    public boolean memoryHud = true;
    public boolean keystrokesHud = false;
    public boolean cpsHud = false;
    public boolean armorHud = false;
    public boolean biomeHud = false;
    public boolean directionHud = false;

    public boolean smoothCamera = true;
    public boolean smoothZoom = true;
    public int zoomFov = 25;
    public boolean zoomScrollable = true;
    public boolean minimalHud = true;
    public float hudScale = 1.0f;
    public int hudOpacity = 72;
    public String accentColor = "#10B981";
    public String hudCorner = "top-left";

    public int parsedAccentRgb() {
        try {
            String hex = accentColor != null && accentColor.startsWith("#")
                    ? accentColor.substring(1)
                    : "10B981";
            return 0xFF000000 | Integer.parseInt(hex, 16);
        } catch (NumberFormatException ignored) {
            return 0xFF10B981;
        }
    }

    public int panelBackgroundArgb() {
        int alpha = Math.max(0, Math.min(255, (hudOpacity * 255) / 100));
        return (alpha << 24) | 0x0B0F14;
    }

    public static Path configPath() {
        return MinecraftClient.getInstance().runDirectory.toPath().resolve(FILE_NAME);
    }

    public static BariumConfig load() {
        Path path = configPath();
        if (Files.exists(path)) {
            try (Reader reader = Files.newBufferedReader(path)) {
                BariumConfig cfg = GSON.fromJson(reader, BariumConfig.class);
                if (cfg != null) {
                    return cfg;
                }
            } catch (IOException ignored) {
                // Varsayılan ayarlarla devam et
            }
        }
        return new BariumConfig();
    }

    public void save() {
        Path path = configPath();
        Path tmp = path.resolveSibling(FILE_NAME + ".tmp");
        try {
            Files.createDirectories(path.getParent());
            try (Writer writer = Files.newBufferedWriter(tmp)) {
                GSON.toJson(this, writer);
            }
            Files.move(tmp, path, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException ignored) {
            // Sessizce atla; oyun çökmesini önle
        }
    }
}
