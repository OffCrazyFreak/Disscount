package pingai.productimage.icecat;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("product-images.icecat")
record IcecatProperties(
        @DefaultValue("") String username,
        @DefaultValue("") String password,
        @DefaultValue("https://data.icecat.biz/export/freexml/EN/files.index.csv.gz") String indexUrl
) {
}
