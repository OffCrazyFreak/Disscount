import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import SearchBarSkeleton from "@/components/custom/search/search-bar-skeleton";

export default function AccountPageLoading() {
  return (
    <div className="space-y-4">
      <SearchBarSkeleton submitButtonLocation="none" />

      <div className="grid place-items-center">
        <BlockLoadingSpinner />
      </div>
    </div>
  );
}
