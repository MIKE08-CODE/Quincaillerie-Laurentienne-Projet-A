/** Avis publiés (A-CAT-05) et « souvent achetés ensemble » (A-CAT-06) sous la fiche produit. */
import { ScrollView, StyleSheet, View } from "react-native";

import { reviewsApi } from "../api/catalog";
import { useAsync } from "../hooks/useAsync";
import { useApp } from "../state/AppContext";
import { useNav } from "../state/Navigation";
import { colors, space } from "../theme/tokens";
import { ProductTile } from "./ProductTile";
import { Card, Divider, T } from "./ui";

function stars(rating: number): string {
  const full = Math.max(0, Math.min(5, Math.round(rating)));
  return "★".repeat(full) + "☆".repeat(5 - full);
}

export function ProductReviews({ productId }: { productId: string }) {
  const { t } = useApp();
  const nav = useNav();
  const reviews = useAsync(() => reviewsApi.forProduct(productId), [productId]);
  const related = useAsync(() => reviewsApi.related(productId), [productId]);

  return (
    <>
      {related.data && related.data.length > 0 && (
        <View style={styles.section}>
          <T variant="heading" accessibilityRole="header">
            {t.product.related}
          </T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.row}>
              {related.data.map((product) => (
                <ProductTile
                  key={product.id}
                  product={product}
                  style={styles.tile}
                  onPress={() => nav.push({ name: "product", id: product.id })}
                />
              ))}
            </View>
          </ScrollView>
        </View>
      )}
      <View style={styles.section}>
        <T variant="heading" accessibilityRole="header">
          {t.product.reviews}
        </T>
        {reviews.data && reviews.data.review_count > 0 ? (
          <Card padded={false}>
            <View style={styles.review}>
              <T variant="label" color={colors.green900}>
                {`${stars(reviews.data.average_rating ?? 0)}  ${t.product.reviewAverage(
                  reviews.data.average_rating ?? 0,
                  reviews.data.review_count,
                )}`}
              </T>
            </View>
            {reviews.data.items.map((review) => (
              <View key={review.id}>
                <Divider />
                <View style={styles.review}>
                  <T variant="label">{`${stars(review.rating)}  ${review.title}`}</T>
                  {/* Texte brut : React Native n'interprète aucun HTML (A-CAT-05). */}
                  <T variant="small">{review.body}</T>
                  <T variant="small" color={colors.muted}>
                    {review.author}
                  </T>
                </View>
              </View>
            ))}
          </Card>
        ) : (
          <T variant="small" color={colors.muted}>
            {t.product.noReviews}
          </T>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  row: { flexDirection: "row", gap: space.md },
  tile: { width: 160 },
  review: { padding: space.lg, gap: space.xs },
});
