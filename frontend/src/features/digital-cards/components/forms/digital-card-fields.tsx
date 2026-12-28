"use client";

import BarcodeValueField from "@/features/digital-cards/components/forms/fields/barcode-value-field";
import CardColorField from "@/features/digital-cards/components/forms/fields/card-color-field";
import CardDetailsSection from "@/features/digital-cards/components/forms/card-details-section";
import CardNameField from "@/features/digital-cards/components/forms/fields/card-name-field";
import CardNoteField from "@/features/digital-cards/components/forms/fields/card-note-field";
import CardTypeField from "@/features/digital-cards/components/forms/fields/card-type-field";
import CodePreview from "@/features/digital-cards/components/forms/code-preview";
import CodeTypeField from "@/features/digital-cards/components/forms/fields/code-type-field";
import CodeValueField from "@/features/digital-cards/components/forms/fields/code-value-field";
import GiftExpiryField from "@/features/digital-cards/components/forms/fields/gift-expiry-field";
import CardPhotosField from "@/features/digital-cards/components/forms/photos/card-photos-field";
import StoreField from "@/features/digital-cards/components/forms/store-field/store-field";

type PhotosProps = Parameters<typeof CardPhotosField>[0];

interface IDigitalCardFieldsProps {
  isEdit: boolean;
  photos: PhotosProps;
}

export default function DigitalCardFields({
  isEdit,
  photos,
}: IDigitalCardFieldsProps) {
  return (
    <>
      <StoreField autoColor={!isEdit} />
      <CardNameField />
      <CardTypeField />
      <GiftExpiryField />

      <CodeValueField />
      <CodeTypeField />
      <CodePreview />
      <BarcodeValueField />

      <CardColorField />
      <CardPhotosField {...photos} />
      <CardNoteField />
      <CardDetailsSection />
    </>
  );
}
