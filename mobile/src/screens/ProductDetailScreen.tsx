import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Button,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  catalogApi,
  type ProductDetail,
  type ProductSummary,
} from "../api/catalog";
import { formatPrice, getTexts, type Language } from "../i18n";

const stockLabels = {
  in_stock: { fr: "En stock", en: "In stock" },
  low_stock: { fr: "Stock faible", en: "Low stock" },
  out_of_stock: { fr: "Rupture", en: "Out of stock" },
};

type DetailState = "loading" | "error" | ProductDetail;

export function ProductDetailScreen({
  product,
  lang,
  onClose,
}: {
  product: ProductSummary;
  lang: Language;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<DetailState>("loading");
  const [attempt, setAttempt] = useState(0);
  const t = getTexts(lang);
  const en = lang === "en";

  useEffect(() => {
    let active = true;
    catalogApi.product(product.id).then(
      (value) => {
        if (active) setDetail(value);
      },
      () => {
        if (active) setDetail("error");
      },
    );
    return () => {
      active = false;
    };
  }, [product.id, attempt]);

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <View style={styles.container}>
        <Button
          title={en ? "Back to catalogue" : "Retour au catalogue"}
          onPress={onClose}
        />
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.title} accessibilityRole="header">
            {en ? product.name_en : product.name_fr}
          </Text>
          <Text>{product.brand}</Text>
          <Text>SKU {product.sku}</Text>
          <Text>{formatPrice(product.price_cents, lang)}</Text>
          {detail === "loading" && (
            <ActivityIndicator
              accessibilityLabel={
                en ? "Loading product" : "Chargement de la fiche"
              }
            />
          )}
          {detail === "error" && (
            <>
              <Text accessibilityRole="alert">
                {en
                  ? "Unable to load this product."
                  : "Impossible de charger cette fiche."}
              </Text>
              <Button
                title={t.retry}
                onPress={() => {
                  setDetail("loading");
                  setAttempt(attempt + 1);
                }}
              />
            </>
          )}
          {typeof detail === "object" && (
            <>
              {detail.images.map((image) => (
                <Image
                  key={image.id}
                  source={{ uri: image.url }}
                  accessibilityLabel={
                    (en ? image.alt_en : image.alt_fr) ?? undefined
                  }
                  style={styles.image}
                  resizeMode="contain"
                />
              ))}
              <Text>{en ? detail.description_en : detail.description_fr}</Text>
              {Object.entries(detail.specs).map(([name, value]) => (
                <Text key={name}>
                  {name}:{" "}
                  {typeof value === "object"
                    ? JSON.stringify(value)
                    : String(value)}
                </Text>
              ))}
              <Text accessibilityRole="header">
                {en ? "Store availability" : "Disponibilité en magasin"}
              </Text>
              {detail.availability.map((store) => (
                <Text key={store.store_id}>
                  {store.store_name}: {stockLabels[store.status][lang]}
                </Text>
              ))}
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: 48, backgroundColor: "#f7f6f2" },
  content: { padding: 16, gap: 8 },
  title: { fontSize: 22, fontWeight: "700" },
  image: { width: "100%", height: 160 },
});
