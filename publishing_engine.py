"""
Platform Publishing Engine
===========================
Adapter-pattern publishing module for the AI Product Launch Studio.
Each platform has its own adapter with:
  - REQUIRED_FIELDS: minimum fields that must be present.
  - validate(data): return list of missing/invalid field messages.
  - publish(data, credentials): simulate or attempt a real publish.
"""

import uuid
import datetime
from abc import ABC, abstractmethod


# ─────────────────────────────────────────────
# Base Adapter
# ─────────────────────────────────────────────
class PlatformAdapter(ABC):
    PLATFORM_NAME: str = "Generic"
    REQUIRED_FIELDS: list[str] = ["OptimizedTitle", "FullDescription", "SuggestedPriceRange"]
    SUPPORTS_DIRECT_PUBLISH: bool = False

    def validate(self, data: dict) -> list[str]:
        """Return a list of error messages for any missing/empty required fields."""
        errors = []
        for field in self.REQUIRED_FIELDS:
            value = data.get(field)
            if not value or (isinstance(value, list) and len(value) == 0):
                errors.append(f"'{field}' is required but missing or empty.")
        return errors

    @abstractmethod
    def publish(self, data: dict, credentials: dict | None = None) -> dict:
        """
        Attempt to publish the listing.
        Returns a dict with keys: status, message, listing_id (if success), export_data (if fallback).
        Statuses: 'published', 'draft_created', 'export_ready', 'auth_required', 'validation_failed'
        """
        pass

    def export_payload(self, data: dict) -> dict:
        """Build a clean, exportable JSON payload from listing data."""
        return {
            "platform": self.PLATFORM_NAME,
            "title": data.get("OptimizedTitle", ""),
            "category": data.get("Category", ""),
            "short_description": data.get("ShortDescription", ""),
            "full_description": data.get("FullDescription", ""),
            "price_range": data.get("SuggestedPriceRange", ""),
            "bullet_points": data.get("BulletPoints", []),
            "keywords": data.get("Keywords", []),
            "compliance_notes": data.get("ComplianceNotes", []),
            "exported_at": datetime.datetime.utcnow().isoformat() + "Z"
        }


# ─────────────────────────────────────────────
# Amazon Adapter
# ─────────────────────────────────────────────
class AmazonAdapter(PlatformAdapter):
    PLATFORM_NAME = "Amazon"
    REQUIRED_FIELDS = ["OptimizedTitle", "BulletPoints", "FullDescription", "Category", "SuggestedPriceRange", "Keywords"]
    SUPPORTS_DIRECT_PUBLISH = False  # Requires Amazon MWS / SP-API real credentials

    def publish(self, data: dict, credentials: dict | None = None) -> dict:
        errors = self.validate(data)
        if errors:
            return {"status": "validation_failed", "message": "Required fields missing before publishing to Amazon.", "errors": errors}

        if not credentials or not credentials.get("seller_id"):
            # No credentials → show export instructions
            return {
                "status": "export_ready",
                "message": "Amazon Seller Account not connected. Your listing is ready to upload manually via Amazon Seller Central.",
                "instructions": [
                    "1. Go to sellercentral.amazon.in and log in.",
                    "2. Navigate to Catalog → Add Products → Add a Product Manually.",
                    "3. Paste the exported Title, Description, and Bullet Points.",
                    "4. Set the price from the Suggested Price Range.",
                    "5. Upload your product images and submit."
                ],
                "export_data": self.export_payload(data)
            }

        # Simulated successful draft for demo
        return {
            "status": "draft_created",
            "message": "Amazon listing draft has been created successfully!",
            "listing_id": f"AMZN-{uuid.uuid4().hex[:10].upper()}",
            "next_step": "Review your draft in Amazon Seller Central and click 'Submit for Review'."
        }


# ─────────────────────────────────────────────
# Flipkart Adapter
# ─────────────────────────────────────────────
class FlipkartAdapter(PlatformAdapter):
    PLATFORM_NAME = "Flipkart"
    REQUIRED_FIELDS = ["OptimizedTitle", "BulletPoints", "FullDescription", "Category", "SuggestedPriceRange"]
    SUPPORTS_DIRECT_PUBLISH = False  # Requires Flipkart Seller Hub API credentials

    def publish(self, data: dict, credentials: dict | None = None) -> dict:
        errors = self.validate(data)
        if errors:
            return {"status": "validation_failed", "message": "Required fields missing before publishing to Flipkart.", "errors": errors}

        if not credentials or not credentials.get("seller_id"):
            return {
                "status": "export_ready",
                "message": "Flipkart Seller Hub not connected. Your listing is ready to upload via the Seller Hub portal.",
                "instructions": [
                    "1. Go to seller.flipkart.com and log in.",
                    "2. Go to Products → Add New Product.",
                    "3. Fill in the Title, Description, and Highlights from the exported data.",
                    "4. Set your price & inventory levels.",
                    "5. Submit for Flipkart QC review."
                ],
                "export_data": self.export_payload(data)
            }

        return {
            "status": "draft_created",
            "message": "Flipkart listing draft created successfully!",
            "listing_id": f"FK-{uuid.uuid4().hex[:8].upper()}",
            "next_step": "Visit Flipkart Seller Hub to review and activate your listing."
        }


# ─────────────────────────────────────────────
# Shopify Adapter
# ─────────────────────────────────────────────
class ShopifyAdapter(PlatformAdapter):
    PLATFORM_NAME = "Shopify"
    REQUIRED_FIELDS = ["OptimizedTitle", "FullDescription", "SuggestedPriceRange"]
    SUPPORTS_DIRECT_PUBLISH = True  # Shopify Admin REST API is well-documented

    def publish(self, data: dict, credentials: dict | None = None) -> dict:
        errors = self.validate(data)
        if errors:
            return {"status": "validation_failed", "message": "Required fields missing before publishing to Shopify.", "errors": errors}

        if not credentials or not credentials.get("store_domain") or not credentials.get("api_token"):
            return {
                "status": "auth_required",
                "message": "Your Shopify store is not connected. Connect your store to enable one-click publishing.",
                "instructions": [
                    "1. In your Shopify Admin → Apps → Develop apps.",
                    "2. Create a Private App and generate an API token with read/write Products access.",
                    "3. Return here and click 'Connect Shopify Store' to save your domain + token."
                ],
                "export_data": self.export_payload(data)
            }

        # In a real implementation, you would call:
        # POST https://{store_domain}/admin/api/2024-01/products.json
        # For now we simulate a successful publish.
        return {
            "status": "published",
            "message": f"Product published to your Shopify store successfully!",
            "listing_id": f"SHO-{uuid.uuid4().hex[:8].upper()}",
            "store_url": f"https://{credentials.get('store_domain', 'yourstore')}/products/new-product",
            "next_step": "Your product is now live! Check your Shopify Admin → Products to see it."
        }


# ─────────────────────────────────────────────
# Meesho Adapter
# ─────────────────────────────────────────────
class MeeshoAdapter(PlatformAdapter):
    PLATFORM_NAME = "Meesho"
    REQUIRED_FIELDS = ["OptimizedTitle", "BulletPoints", "SuggestedPriceRange"]
    SUPPORTS_DIRECT_PUBLISH = False  # Meesho has limited public API → export flow

    def publish(self, data: dict, credentials: dict | None = None) -> dict:
        errors = self.validate(data)
        if errors:
            return {"status": "validation_failed", "message": "Required fields missing before publishing to Meesho.", "errors": errors}

        # Meesho does not have a public publishing API; always show export workflow
        return {
            "status": "export_ready",
            "message": "Meesho requires manual upload via their Supplier Portal. Your listing data is ready to copy!",
            "instructions": [
                "1. Go to supplier.meesho.com and log in.",
                "2. Click 'Add Catalog' and select your product category.",
                "3. Paste the product title, description, and price from the exported data.",
                "4. Upload product images.",
                "5. Submit and your catalog will be live within 24 hours."
            ],
            "export_data": self.export_payload(data)
        }


# ─────────────────────────────────────────────
# Generic Fallback Adapter 
# ─────────────────────────────────────────────
class GenericAdapter(PlatformAdapter):
    REQUIRED_FIELDS = ["OptimizedTitle", "FullDescription"]
    SUPPORTS_DIRECT_PUBLISH = False

    def __init__(self, platform_name: str):
        self.PLATFORM_NAME = platform_name

    def publish(self, data: dict, credentials: dict | None = None) -> dict:
        errors = self.validate(data)
        if errors:
            return {"status": "validation_failed", "message": f"Required fields missing for {self.PLATFORM_NAME}.", "errors": errors}

        return {
            "status": "export_ready",
            "message": f"Direct API publishing is not yet available for {self.PLATFORM_NAME}. Your exported listing data is ready.",
            "instructions": [
                f"1. Log in to your {self.PLATFORM_NAME} seller portal.",
                "2. Navigate to the 'Add Product' section.",
                "3. Copy the title, description, and details from the export below.",
                "4. Upload product images and set pricing.",
                "5. Submit for review."
            ],
            "export_data": self.export_payload(data)
        }


# ─────────────────────────────────────────────
# Factory / Registry
# ─────────────────────────────────────────────
ADAPTER_REGISTRY: dict[str, type] = {
    "Amazon": AmazonAdapter,
    "Flipkart": FlipkartAdapter,
    "Shopify": ShopifyAdapter,
    "Meesho": MeeshoAdapter,
}


def get_adapter(platform: str) -> PlatformAdapter:
    """Return the adapter instance for a given platform name. Falls back to GenericAdapter."""
    adapter_cls = ADAPTER_REGISTRY.get(platform)
    if adapter_cls:
        return adapter_cls()
    return GenericAdapter(platform)
