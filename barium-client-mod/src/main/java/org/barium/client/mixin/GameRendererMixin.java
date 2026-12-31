package org.barium.client.mixin;

import net.minecraft.client.render.Camera;
import net.minecraft.client.render.GameRenderer;
import org.barium.client.BariumClientMod;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(GameRenderer.class)
public abstract class GameRendererMixin {
    @Unique
    private float barium$zoomFactor = 1.0f;

    @Inject(method = "getFov", at = @At("RETURN"), cancellable = true)
    private void barium$applySmoothZoom(Camera camera, float tickDelta, boolean changingFov, CallbackInfoReturnable<Float> cir) {
        if (!BariumClientMod.config.smoothZoom || BariumClientMod.zoomKey == null) {
            return;
        }
        float baseFov = cir.getReturnValue();
        boolean zooming = BariumClientMod.zoomKey.isPressed();
        float targetFactor = zooming
                ? Math.max(0.15f, Math.min(0.85f, BariumClientMod.config.zoomFov / Math.max(30f, baseFov)))
                : 1.0f;

        barium$zoomFactor += (targetFactor - barium$zoomFactor) * 0.28f;
        if (Math.abs(1.0f - barium$zoomFactor) > 0.002f) {
            cir.setReturnValue(baseFov * barium$zoomFactor);
        }
    }
}
