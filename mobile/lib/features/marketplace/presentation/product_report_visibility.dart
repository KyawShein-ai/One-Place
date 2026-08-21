bool showProductReportControl({
  required bool isAuthenticated,
  required bool isListingOwner,
}) =>
    isAuthenticated && !isListingOwner;
