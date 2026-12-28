import { useCallback, useRef } from "react";
import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useTranslation } from "react-i18next";
import { getDesktopHost, isElectronRuntime } from "@/desktop/host";
import {
  normalizePickedImageAssets,
  pickImagesWithDesktopDialog,
  type PickedImageAttachmentInput,
} from "@/hooks/image-attachment-picker";
import { splitLibraryAssets } from "./use-file-picker";
import type { SelectedFile } from "@/attachments/selected-file";
import { isIOS, isWeb } from "@/constants/platform";

interface UseImageAttachmentPickerResult {
  pickMedia: () => Promise<{ images: PickedImageAttachmentInput[]; videos: SelectedFile[] } | null>;
}

async function prepareMedia(assets: ImagePicker.ImagePickerAsset[]) {
  const { images, videos } = isIOS ? splitLibraryAssets(assets) : { images: assets, videos: [] };
  return { images: await normalizePickedImageAssets(images), videos };
}

export function useImageAttachmentPicker(): UseImageAttachmentPickerResult {
  const { t } = useTranslation();
  const [mediaPermission, requestMediaPermission] = ImagePicker.useMediaLibraryPermissions();
  const isPickingRef = useRef(false);

  const ensurePermission = useCallback(async () => {
    let currentPermission = mediaPermission;

    if (
      !currentPermission ||
      currentPermission.status === ImagePicker.PermissionStatus.UNDETERMINED
    ) {
      currentPermission = await requestMediaPermission();
    } else if (!currentPermission.granted) {
      currentPermission = await requestMediaPermission();
    }

    if (!currentPermission?.granted) {
      Alert.alert(
        t("imageAttachmentPicker.permissionTitle"),
        isIOS
          ? t("imageAttachmentPicker.mediaPermissionMessage")
          : t("imageAttachmentPicker.permissionMessage"),
      );
      return false;
    }

    return true;
  }, [mediaPermission, requestMediaPermission, t]);

  const pickMedia = useCallback(async () => {
    if (isPickingRef.current) {
      return null;
    }

    isPickingRef.current = true;

    try {
      if (isWeb && isElectronRuntime()) {
        const selectedImages = await pickImagesWithDesktopDialog(getDesktopHost()?.dialog);
        if (selectedImages.length === 0) {
          return null;
        }
        return { images: selectedImages, videos: [] };
      }

      const hasPermission = await ensurePermission();
      if (!hasPermission) {
        return null;
      }

      const pendingResult = await ImagePicker.getPendingResultAsync();
      if (pendingResult && "canceled" in pendingResult && !pendingResult.canceled) {
        return await prepareMedia(pendingResult.assets);
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: isIOS ? ["images", "videos"] : ["images"],
        allowsMultipleSelection: true,
        quality: 1,
      });

      if (result.canceled) {
        return null;
      }

      return await prepareMedia(result.assets);
    } catch (error) {
      console.error("[ImageAttachmentPicker] Failed to pick media:", error);
      Alert.alert(
        t("imageAttachmentPicker.errorTitle"),
        isIOS
          ? t("imageAttachmentPicker.failedToSelectMedia")
          : t("imageAttachmentPicker.failedToSelect"),
      );
      return null;
    } finally {
      isPickingRef.current = false;
    }
  }, [ensurePermission, t]);

  return { pickMedia };
}
