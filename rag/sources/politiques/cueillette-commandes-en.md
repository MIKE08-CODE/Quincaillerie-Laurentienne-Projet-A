---
title: Online Order Pickup
language: en
category: politiques
version: 1.0
date: 2026-12-02
status: brouillon-a-valider
---
# Online Order Pickup

The test workflow covers online orders and in-store pickup. The web and API flows were verified in isolation; the physical mobile demonstration is still pending. Sales and pickup terms require approval before publication.

## Placing an order

1. Create a customer account and confirm your email address. An unverified account cannot place an order.
2. Add items to your cart. The cart is saved in your account: you find it both on the web and on your phone.
3. Choose **one pickup store**: Saint-Jérôme, Sainte-Agathe-des-Monts or Mont-Tremblant. All items in an order must be available in that store; the cart clearly flags those that are not.
4. An order can contain at most **20 units of the same product**.
5. Pay online by card. Payment is handled by our secure payment provider: we never see or store your full card number.

Prices and taxes (GST and QST) are calculated by our systems at payment. Once an order is paid, its price no longer changes.

## Item reservation

When you start the payment, the items are **reserved for 15 minutes** in the chosen store. If payment is not completed within that time, the reservation expires and the items become available to other customers again. You can then start your order over.

## Order tracking

Your order goes through the following steps, visible in your account and in the mobile app:

- **paid**: the payment is confirmed;
- **preparing**: a store employee is gathering your items;
- **ready for pickup**: the pickup QR code is available in the test order details.
- **picked up**: the order has been handed to you.

Ask the store about third-party pickup arrangements. Keep the QR code confidential.

## Picking up the order

Go to the pickup counter of the chosen store with:

- the **QR code** shown in the app or in your web account; or
- your **order number** and your **last name**.

Ask the store about third-party pickup arrangements. Keep the QR code confidential.

## Orders not picked up

The test pickup QR code expires after seven days. The holding period, handling of uncollected orders and any refund remain to be confirmed with the store.

## Review note

Check your order status in your account. Keep your QR code confidential. For cancellation, third-party pickup or an uncollected order, contact the store; arrangements depend on approved policy and available features.

## References

- Store Hours and Locations (document `politiques/magasins-heures`).
- Return and Exchange Policy (document `politiques/retours-echanges`).
- Project business rules: RA-A-01, RA-A-02 (15-minute reservation), RA-A-05, RA-A-06 (pickup token), RA-A-07; requirements A-PCK-01 to A-PCK-04.

*Fictional document written with the help of an AI tool for the Quincaillerie Laurentienne project; pending validation by the team.*
