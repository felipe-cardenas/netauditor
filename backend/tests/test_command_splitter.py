from netauditor.core.command_splitter import CommandSplitter


class TestCommandSplitter:
    def test_split_show_version(self):
        content = "SW01#show version\nCisco IOS Software\nSW01#show running-config\nhostname SW01\n"
        blocks = CommandSplitter.split(content)
        assert len(blocks) >= 2

    def test_split_comment_markers(self):
        content = "##### COMMAND: show version #####\nCisco IOS Software\n##### COMMAND: show running-config #####\nhostname SW01\n"
        blocks = CommandSplitter.split(content)
        assert len(blocks) >= 2
        assert any("show version" in b.get("comando", "") for b in blocks)
        assert any("show running-config" in b.get("comando", "") for b in blocks)

    def test_split_dash_markers(self):
        content = "--- show interfaces status ---\nPort    Status   Vlan\n--- show spanning-tree ---\nVLAN 1\n"
        blocks = CommandSplitter.split(content)
        assert len(blocks) >= 1

    def test_split_single_block(self):
        content = "Cisco IOS Software\nVersion 15.2\n"
        blocks = CommandSplitter.split(content)
        assert len(blocks) == 1
        assert blocks[0]["comando"] == ""

    def test_split_hostname_change(self):
        content = "SW01#show version\nIOS\nSW02#show version\nIOS\n"
        blocks = CommandSplitter.split(content)
        for block in blocks:
            if "show version" in block.get("comando", ""):
                assert block["hostname"] in ("SW01", "SW02")

    def test_split_tech_support(self):
        content = "SW01#show tech-support\nmany lines of output\n"
        blocks = CommandSplitter.split(content)
        assert len(blocks) >= 1
