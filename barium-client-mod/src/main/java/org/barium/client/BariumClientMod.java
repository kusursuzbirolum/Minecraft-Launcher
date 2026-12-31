package org.barium.client;

import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.HudRenderCallback;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.InputUtil;
import org.barium.client.config.BariumConfig;
import org.barium.client.hud.BariumHudRenderer;
import org.barium.client.screen.BariumHudMenuScreen;
import org.lwjgl.glfw.GLFW;

public final class BariumClientMod implements ClientModInitializer {
    public static BariumConfig config = new BariumConfig();

    public static KeyBinding menuKey;
    public static KeyBinding zoomKey;
    public static KeyBinding toggleHudKey;
    public static KeyBinding fullBrightKey;

    private static double previousGamma = 1.0;

    @Override
    public void onInitializeClient() {
        config = BariumConfig.load();

        menuKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.bariumclient.menu",
                InputUtil.Type.KEYSYM,
                GLFW.GLFW_KEY_RIGHT_SHIFT,
                "category.bariumclient"
        ));

        zoomKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.bariumclient.zoom",
                InputUtil.Type.KEYSYM,
                GLFW.GLFW_KEY_C,
                "category.bariumclient"
        ));

        toggleHudKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.bariumclient.toggle_hud",
                InputUtil.Type.KEYSYM,
                GLFW.GLFW_KEY_K,
                "category.bariumclient"
        ));

        fullBrightKey = KeyBindingHelper.registerKeyBinding(new KeyBinding(
                "key.bariumclient.fullbright",
                InputUtil.Type.KEYSYM,
                GLFW.GLFW_KEY_G,
                "category.bariumclient"
        ));

        HudRenderCallback.EVENT.register(BariumHudRenderer::render);

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            while (menuKey.wasPressed()) {
                if (client.currentScreen == null) {
                    client.setScreen(new BariumHudMenuScreen(null));
                }
            }
            while (toggleHudKey.wasPressed()) {
                config.hudEnabled = !config.hudEnabled;
                config.save();
            }
            while (fullBrightKey.wasPressed()) {
                config.fullBright = !config.fullBright;
                applyGamma(client, config.fullBright);
                config.save();
            }
            if (client.options != null) {
                if (config.fullBright && client.options.getGamma().getValue() < 10.0) {
                    previousGamma = client.options.getGamma().getValue();
                    client.options.getGamma().setValue(15.0);
                }
            }
        });
    }

    private static void applyGamma(net.minecraft.client.MinecraftClient client, boolean enabled) {
        if (client.options == null) return;
        if (enabled) {
            previousGamma = Math.min(1.0, client.options.getGamma().getValue());
            client.options.getGamma().setValue(15.0);
        } else {
            client.options.getGamma().setValue(previousGamma);
        }
    }
}
