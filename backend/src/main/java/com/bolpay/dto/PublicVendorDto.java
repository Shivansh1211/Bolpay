package com.bolpay.dto;

import com.bolpay.service.MenuPricing;
import java.util.List;

public record PublicVendorDto(String slug, String businessName, String description, String bannerUrl,
                              List<MenuPricing.Item> menu) {}
