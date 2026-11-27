# Beryl Vanity v1.1.0

Builds on v1.0.0 (see RELEASE.md). Saved 2026-11-26 (US).

## Added
- **Lite engine (now the default):** Kandinsky 6.0 Lite (`4c487e8b…`) on the private Space `AIBRUH/beryl-lite`, free ZeroGPU, text or image to 5 s video with sound, 864×480. Nothing paid starts unless Flagship is chosen by name.
- **Beryl Studio** in the IDE preview pane: create, script studio, image editor, assets by project, workspace code viewer.
- **Adaptive layout:** preview hidden until there is work.
- **Storyville:** honest indicator lights (off, starting, partial, ready, fault), no auto-start, tunnel address read from the live Kaggle log, repaired notebook (Ollama download with checksum, ComfyUI line breaks, internet and token checks).
- **Flagship fallback:** one retry on RTX PRO 6000 when the H200 job fails or never starts.
- Fixes: videos over 50 MB play in the IDE; long Flagship renders no longer time out in the composer.

## Verified
| Test | Result |
|---|---|
| Lite on its Space, from a reference image | 5 s, 864×480, audio track, 44 s GPU |
| Lite through the IDE, text only | passed, engine `beryl-lite`, cost 0 |
| Flagship fallback logic | passed with a stand-in launcher (no GPU) |
| Studio tabs, project save, image edit save | passed in the browser |
| Large video streaming and range requests | passed |

## Not verified or not working
- **Storyville has not reached green.** The fixed notebook has not completed a boot.
- **Flagship cannot currently run:** Hugging Face Jobs answered 402, credit balance insufficient.
- RTX PRO 6000 has never rendered Flagship for real.
- `storyville-images` (text to image) was in a runtime error and is not fixed.
- Lite long films longer than one shot, and the composer's engine picker, were not clicked through.
- The Hugging Face Beryl Space UI does not yet have projects, the image editor or the new design.
