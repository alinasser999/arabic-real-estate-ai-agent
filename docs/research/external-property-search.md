# External property search research

**Date:** 2026-11-16  
**Scope:** Publicly indexed real-estate listings that employees explicitly ask the assistant to find outside Acme Realty's inventory. This is not a lead-generation or contact-harvesting feature.

## Recommendation

Use a server-side search-provider adapter and begin with Tavily's official Search API using a company-owned API key and its free 1,000 monthly credits. The official TypeScript SDK supports search, domain restrictions, and result content; its no-key mode is shared and rate-limited, so it is useful only for a quick demo, not the eight-person internal service. Set the credit plan to stop at the free allowance and never permit paid overage. Tavily's official docs describe 1,000 free monthly credits without a card; basic/fast searches cost one credit and advanced searches cost two. ([Tavily credits and pricing](https://docs.tavily.com/documentation/api-credits), [Tavily Search API](https://docs.tavily.com/documentation/api-reference/endpoint/search), [official TypeScript SDK](https://github.com/tavily-ai/tavily-js))

For a production-quality alternative, evaluate Brave's LLM Context endpoint. It is purpose-built to return extracted, ranked context and source metadata to agents in one request, without the application separately fetching pages. Its published Search plan is $5/1,000 calls with $5 monthly credits, but account activation requires a payment method, so it is not the best fit for a strict no-card/free setup. ([Brave LLM Context API](https://api-dashboard.search.brave.com/documentation/services/llm-context), [Brave Search API pricing](https://brave.com/search/api/))

Do not make an unmaintained public SearXNG instance the production dependency. Self-hosted SearXNG is an open-source option, but its JSON format must be enabled by the instance and many public instances disable it; its search query is passed to underlying external engines. ([SearXNG Search API docs](https://github.com/searxng/searxng/blob/master/docs/dev/search_api.rst))

## Source and platform constraints

- **Dubizzle Egypt:** Its current terms prohibit automated spiders, crawlers, data-mining tools, scraping, and commercial collection of personal data. The exception for general-purpose search engines is narrow and explicitly excludes services specializing in classified listings. Because Acme Realty is a brokerage assistant, do not assume showing Dubizzle listing content in this product is covered; production use needs written permission or a licensed partner API. The implementation never crawls listing pages, downloads images, collects contact details, or stores results. ([Dubizzle Egypt Terms of Use](https://help.dubizzle.com.eg/hc/en-us/articles/4405534023823-What-are-Terms-of-Use))
- **Facebook Marketplace:** Meta's Content Library includes some public Marketplace listings, but its own documentation frames the Library/API as research access and requires research-tool approvals for downloadable data. It is not a normal commercial listings API for this brokerage bot. Do not automate Facebook login, browser interaction, or Marketplace scraping. External result display stays disabled until source access is reviewed; if it is not approved, offer a manual Marketplace link instead. ([Meta Content Library overview and eligibility](https://developers.facebook.com/docs/content-library-and-api/content-library))
- **Other Egyptian property portals:** Property Finder's published conditions include a separate API-access agreement for customers and CRM integrations; this supports a future authorized partner integration, not anonymous scraping. The Official Egyptian Real Estate Platform's terms prohibit extracting or reusing listing data without authorization. Review source terms or obtain an API/permission before enabling a domain for commercial result display. ([Property Finder Egypt API terms](https://www.propertyfinder.eg/en/terms-and-conditions.html), [Official Egyptian Real Estate Platform terms](https://realestate.gov.eg/en/terms-and-conditions))
- Search provider content is untrusted user-generated text. It must never be injected into system instructions, treated as company truth, or allowed to trigger a spreadsheet write.

## Safe request flow

1. Search Acme Realty's authorized inventory first. Ask whether to search the web only after the internal search has no suitable result, matching the existing product decision.
2. Ask for explicit consent before sending the query outside the company's system. Build the query from non-sensitive property criteria only (transaction, property type, area, budget, location); remove employee/client/owner names, phone numbers, emails, and internal notes.
3. Call one provider adapter on the backend with country `Egypt`, Arabic preference, a five-result cap, bounded timeout, and a hard-coded allowlist of the requested public portals. Use Tavily `include_domains_mode: "restrict"`; do not use its Crawl/Extract endpoints on Dubizzle or Facebook. Keep the provider key in server environment configuration.
4. Normalize results into `{title, url, shortSnippet?, sourceDomain, retrievedAt}`. Accept HTTPS links only; deduplicate URLs; limit result count and text length; strip phone numbers/emails and unsafe markup. Never return or store scraped contact data, photos, or full descriptions.
5. Tell the employee that results are external and unverified, prices/availability may be stale, and they must open the original page to verify. Keep external results separate from inventory and never treat them as an available company unit. Source-specific commercial permissions remain a production gate.
6. If the provider is unconfigured, rate-limited, or fails, say external search is temporarily unavailable. Do not silently invent results. Add provider contract tests with mocked responses; no live paid calls are required for verification.

## Implementation implications

- Keep the current `ExternalSearchProvider` boundary; adapt the selected provider behind it rather than let the model make arbitrary network requests.
- Set domain filters, query privacy checks, result sanitization, and outbound consent in backend code, not in a prompt.
- Keep all returned links labeled as unverified external listings and do not write them to Google Sheets/Drive or the internal property database.
- Provider selection is not a guarantee of listing coverage: search engines may omit private, unindexed, expired, or recently posted listings. The bot must explain this and offer the employee a direct search link when appropriate.

